/* Reference pilot and host oracle. Output goes to stdout, never to a fixture
 * unless the caller explicitly asks to regenerate one. */
#include "flight.h"
#include <assert.h>
#include <inttypes.h>
#include <stdio.h>
#include <string.h>

struct Hold { int ticks, mask; };

static const struct {
    const char *name;
    int mission, status, score;
    struct Hold controls[6];
} cases[] = {
    { "01",   0, FLIGHT_LANDED, 843, {{480,0}, {175,1}, {4500,0}} },
    { "02",   1, FLIGHT_LANDED, 821, {{475,0}, {85,3}, {120,1}, {4500,0}} },
    { "03",   2, FLIGHT_LANDED, 773, {{150,0}, {100,5}, {475,0}, {35,5},
                                       {140,1}, {4500,0}} },
    { "edge", 0, FLIGHT_LANDED, 765, {{487,0}, {4500,1}} },
    { "late", 0, FLIGHT_HARD,     0, {{488,0}, {4500,1}} }
};

int main(int argc, char **argv)
{
    if (argc != 2) return 2;
    for (unsigned i = 0; i < sizeof cases / sizeof cases[0]; ++i) {
        if (strcmp(cases[i].name, argv[1]) != 0) continue;
        flight_reset(cases[i].mission);
        printf("LB1 %d\n", cases[i].mission);
        for (unsigned j = 0; j < 6; ++j) {
            struct Hold h = cases[i].controls[j];
            for (int t = 0; t < h.ticks; ++t) {
                int status = flight_step(h.mask);
                printf("%d %08" PRIx32 "\n", h.mask, flight_hash());
                if (status != FLIGHT_FLYING) {
                    assert(status == cases[i].status);
                    assert(flight_get(FLIGHT_SCORE) == cases[i].score);
                    assert(flight_get(FLIGHT_Y) == 0);
                    return 0;
                }
            }
        }
        return 1;
    }
    return 2;
}
