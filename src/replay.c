/*
 * Late Burn LB1 verifier. The same state transition and hash drive the web
 * game, this host test and the QNX 8.0 periodic-pulse runner.
 */
#include "flight.h"

#include <errno.h>
#include <inttypes.h>
#include <stdio.h>
#include <string.h>

#ifdef __QNXNTO__
#include <signal.h>
#include <sys/neutrino.h>
#include <sys/siginfo.h>
#include <time.h>
#endif

enum { LB_MAX_TICKS = 4500, LB_ROW_LEN = 10 };
enum { LB_OK = 0, LB_DIVERGED = 1, LB_INVALID = 2, LB_SYSTEM = 3 };

/* The exporter replaces this marker with validated, quoted ASCII rows.
 * Separate short rows avoid depending on support for giant string literals. */
static const char lb_replay_rows[][LB_ROW_LEN + 1] = {
/*LATE_BURN_LB1*/
""
};

struct lb_replay_step {
    uint32_t expected;
    unsigned char mask;
};

static struct lb_replay_step lb_replay_steps[LB_MAX_TICKS];
static int lb_replay_mission;
static int lb_replay_count;

static int lb_replay_error(int line, const char *why)
{
    fprintf(stderr, "INVALID line=%d %s\n", line, why);
    return LB_INVALID;
}

/* The entire input is checked before starting the QNX clock. No file access
 * or parsing is needed in the tick loop. Line numbers include the header. */
static int lb_replay_row(int line, const char *row, int length)
{
    if (line == 1) {
        if (length != 5 || memcmp(row, "LB1 ", 4) ||
            row[4] < '0' || row[4] > '2')
            return lb_replay_error(line, "expected LB1 and mission 0, 1 or 2");
        lb_replay_mission = row[4] - '0';
        return LB_OK;
    }
    if (lb_replay_count == LB_MAX_TICKS)
        return lb_replay_error(line, "more than 4500 ticks");
    if (length != LB_ROW_LEN || row[0] < '0' || row[0] > '7' || row[1] != ' ')
        return lb_replay_error(line, "expected mask 0..7, space and eight hex digits");

    uint32_t hash = 0;
    for (int i = 2; i < LB_ROW_LEN; ++i) {
        int c = row[i];
        if (c >= '0' && c <= '9')
            hash = (hash << 4) | (unsigned)(c - '0');
        else if (c >= 'a' && c <= 'f')
            hash = (hash << 4) | (unsigned)(c - 'a' + 10);
        else
            return lb_replay_error(line, "expected lowercase hexadecimal hash");
    }
    lb_replay_steps[lb_replay_count++] =
        (struct lb_replay_step){hash, (unsigned char)(row[0] - '0')};
    return LB_OK;
}

static int lb_replay_file(FILE *in)
{
    char row[LB_ROW_LEN];
    int length = 0, line = 1, c;
    while ((c = fgetc(in)) != EOF) {
        if (c == '\n') {
            if (lb_replay_row(line++, row, length))
                return LB_INVALID;
            length = 0;
        } else {
            if (length == LB_ROW_LEN)
                return lb_replay_error(line, "row too long");
            row[length++] = (char)c;
        }
    }
    if (ferror(in)) {
        perror("read LB1");
        return LB_SYSTEM;
    }
    if (length)
        return lb_replay_row(line, row, length);
    return LB_OK;
}

#ifdef __QNXNTO__
/* QNX SDP 8.0 C Library Reference: ChannelCreate, ConnectAttach, sigevent,
 * timer_create, timer_settime, MsgReceivePulse. Links in docs/replay.md.
 * A private, dedicated side channel avoids collisions with stdio. */
static int lb_replay_chid = -1;
static int lb_replay_coid = -1;
static timer_t lb_replay_timer;
static int lb_replay_created;

static int lb_replay_open_clock(void)
{
    struct sigevent event = {0};
    struct itimerspec period = {0};
    period.it_value.tv_nsec = 20000000L; /* 50 Hz */
    period.it_interval = period.it_value;

    lb_replay_chid = ChannelCreate(_NTO_CHF_PRIVATE);
    if (lb_replay_chid == -1) {
        perror("ChannelCreate");
        return LB_SYSTEM;
    }
    lb_replay_coid = ConnectAttach(0, 0, lb_replay_chid, _NTO_SIDE_CHANNEL, 0);
    if (lb_replay_coid == -1) {
        perror("ConnectAttach");
        return LB_SYSTEM;
    }
    SIGEV_PULSE_INIT(&event, lb_replay_coid, SIGEV_PULSE_PRIO_INHERIT,
                     _PULSE_CODE_MINAVAIL, 0);
    if (timer_create(CLOCK_MONOTONIC, &event, &lb_replay_timer) == -1) {
        perror("timer_create");
        return LB_SYSTEM;
    }
    lb_replay_created = 1;
    if (timer_settime(lb_replay_timer, 0, &period, NULL) == -1) {
        perror("timer_settime");
        return LB_SYSTEM;
    }
    return LB_OK;
}

static int lb_replay_wait_tick(void)
{
    struct _pulse pulse;
    for (;;) {
        if (MsgReceivePulse(lb_replay_chid, &pulse, sizeof pulse, NULL) == -1) {
            if (errno == EINTR)
                continue;
            perror("MsgReceivePulse");
            return LB_SYSTEM;
        }
        /* Never reply to a pulse. Ignore unrelated codes without stepping. */
        if (pulse.code == _PULSE_CODE_MINAVAIL)
            return LB_OK;
    }
}

static int lb_replay_close_clock(void)
{
    int result = LB_OK;
    if (lb_replay_created && timer_delete(lb_replay_timer) == -1) {
        perror("timer_delete");
        result = LB_SYSTEM;
    }
    if (lb_replay_coid != -1 && ConnectDetach(lb_replay_coid) == -1) {
        perror("ConnectDetach");
        result = LB_SYSTEM;
    }
    if (lb_replay_chid != -1 && ChannelDestroy(lb_replay_chid) == -1) {
        perror("ChannelDestroy");
        result = LB_SYSTEM;
    }
    return result;
}
#endif

static int lb_replay_check(void)
{
    for (int i = 0; i < lb_replay_count; ++i) {
#ifdef __QNXNTO__
        if (lb_replay_wait_tick())
            return LB_SYSTEM;
#endif
        const struct lb_replay_step *step = &lb_replay_steps[i];
        int status = flight_step(step->mask);
        uint32_t actual = flight_hash();
        if (actual != step->expected) {
            fprintf(stderr, "DIVERGED tick=%d expected=%08" PRIx32
                    " actual=%08" PRIx32 " mask=%u status=%d\n",
                    i + 1, step->expected, actual, (unsigned)step->mask, status);
            return LB_DIVERGED;
        }
        if (status && i + 1 != lb_replay_count)
            return lb_replay_error(i + 3, "input after terminal state");
        if (!status && i + 1 == lb_replay_count)
            return lb_replay_error(i + 2, "missing terminal state");
    }
    return LB_OK;
}

int main(int argc, char **argv)
{
    if (argc > 2 || (argc == 1 && !lb_replay_rows[0][0])) {
        fprintf(stderr, "usage: %s <flight.lbr> (omit path for embedded flight)\n",
                argv[0]);
        return LB_INVALID;
    }
    if (argc == 2) {
        FILE *in = fopen(argv[1], "rb");
        if (!in) {
            perror(argv[1]);
            return LB_SYSTEM;
        }
        int result = lb_replay_file(in);
        fclose(in);
        if (result)
            return result;
    } else {
        for (int i = 0; lb_replay_rows[i][0]; ++i) {
            const char *row = lb_replay_rows[i];
            if (lb_replay_row(i + 1, row, (int)strlen(row)))
                return LB_INVALID;
        }
    }
    if (!lb_replay_count)
        return lb_replay_error(1, "expected LB1 header and at least one tick");

    flight_reset(lb_replay_mission);
#ifdef __QNXNTO__
    const char *clock_name = "qnx-pulse";
    int result = lb_replay_open_clock();
    if (!result)
        result = lb_replay_check();
    int close_result = lb_replay_close_clock();
    if (!result)
        result = close_result;
#else
    const char *clock_name = "host";
    int result = lb_replay_check();
#endif
    if (!result) {
        printf("PASS mission=%d ticks=%d status=%d score=%d hash=%08" PRIx32
               " clock=%s\n", lb_replay_mission, lb_replay_count,
               flight_get(FLIGHT_STATUS), flight_get(FLIGHT_SCORE), flight_hash(), clock_name);
    }
    return result;
}
