#include "flight.h"

/* Each step lasts 1/50 s. Velocities are in micrometres/s. Positions are
 * in hundredths of a micrometre, so old_v + new_v integrates one tick
 * exactly under constant acceleration, including free fall. */
enum {
    POS_PER_MM = 100000, GRAVITY_STEP = 32400, ENGINE_STEP = 144000,
    MAX_TILT = 24000, PAD_MARGIN = 17000, LAST_TICK = 4500
};

struct Mission {
    int x, y, vx, vy;                   /* mm, mm/s */
    int fuel, down, side, tilt;         /* engine budget and touchdown limits */
};

static const struct Mission missions[] = {
    {     0, 150000,     0, -4000, 750000, 4500, 3000, 10000 },
    {-52000, 182000,  4900, -6500, 560000, 3000, 2000,  7000 },
    { 44000, 194000, -7000, -9000, 480000, 2200, 1000,  5000 }
};

static struct {
    int64_t x, y;
    int vx, vy, tilt, rate, fuel, throttle, mission, tick, status;
} ship;

static int magnitude(int n) { return n < 0 ? -n : n; }

static int nearest(int64_t n, int unit)
{
    return (int)((n + (n < 0 ? -unit / 2 : unit / 2)) / unit);
}

void flight_reset(int mission)
{
    ship.mission = (mission >= 0 && mission < 3) ? mission : 0;
    const struct Mission *m = &missions[ship.mission];
    ship.x = (int64_t)m->x * POS_PER_MM;
    ship.y = (int64_t)m->y * POS_PER_MM;
    ship.vx = m->vx * 1000;
    ship.vy = m->vy * 1000;
    ship.fuel = m->fuel;
    ship.tilt = ship.rate = ship.throttle = ship.tick = 0;
    ship.status = FLIGHT_FLYING;
}

static void steer(int mask)
{
    /* Damped attitude controller. Opposing inputs cancel. */
    int goal = MAX_TILT * (!!(mask & FLIGHT_RIGHT) - !!(mask & FLIGHT_LEFT));
    int error = goal - ship.tilt;
    if (magnitude(error) <= 100 && magnitude(ship.rate) <= 12) {
        ship.tilt = goal;
        ship.rate = 0;
        return;
    }
    ship.rate += (10 * error - 185 * ship.rate) / 1000;
    if (ship.rate > 1000) ship.rate = 1000;
    if (ship.rate < -1000) ship.rate = -1000;
    ship.tilt += ship.rate;
    if (magnitude(ship.tilt) >= MAX_TILT) {
        ship.tilt = ship.tilt > 0 ? MAX_TILT : -MAX_TILT;
        ship.rate = 0;
    }
}

static int ramp(int throttle, int burning)
{
    if (burning) return throttle > 750 ? 1000 : throttle + 250;
    return throttle < 250 ? 0 : throttle - 250;
}

static int stop_distance(void)
{
    /* Integrate the transient first. At constant acceleration the remaining
     * distance in position units is speed squared divided by delta-v. */
    int64_t speed = -(int64_t)ship.vy;
    int64_t distance = 0;
    int thrust = ship.throttle;
    if (speed <= 0) return 0;
    while (thrust < 1000) {
        thrust = ramp(thrust, 1);
        int decel = ENGINE_STEP * thrust / 1000 - GRAVITY_STEP;
        if (speed <= decel) {
            distance += speed * speed / decel;
            speed = 0;
            break;
        }
        distance += 2 * speed - decel;
        speed -= decel;
    }
    distance += speed * speed / (ENGINE_STEP - GRAVITY_STEP);
    return (int)((distance + POS_PER_MM - 1) / POS_PER_MM);
}

static int touchdown(void)
{
    const struct Mission *m = &missions[ship.mission];
    if (magnitude(nearest(ship.x, POS_PER_MM)) > PAD_MARGIN) return FLIGHT_OFF_PAD;
    if (-nearest(ship.vy, 1000) > m->down) return FLIGHT_HARD;
    if (magnitude(nearest(ship.vx, 1000)) > m->side) return FLIGHT_DRIFT;
    if (magnitude(ship.tilt) > m->tilt) return FLIGHT_TIPPED;
    return FLIGHT_LANDED;
}

int flight_step(int mask)
{
    if (ship.status != FLIGHT_FLYING) return ship.status;
    if (mask < 0 || mask > 7) return -1;
    ++ship.tick;
    steer(mask);
    ship.throttle = ramp(ship.throttle, mask & FLIGHT_BURN);
    if (ship.throttle > ship.fuel) ship.throttle = ship.fuel;
    ship.fuel -= ship.throttle;

    /* Small-angle sine and cosine series through orders 5 and 6. At the
     * 24-degree limit the next sine term is under one part per million. */
    int64_t r = (int64_t)ship.tilt * 174533 / 10000; /* microradians */
    int64_t r2 = r * r / 1000000;
    int64_t r4 = r2 * r2 / 1000000;
    int64_t r6 = r4 * r2 / 1000000;
    int64_t sine = r * (1000000 - r2 / 6 + r4 / 120) / 1000000;
    int64_t cosine = 1000000 - r2 / 2 + r4 / 24 - r6 / 720;
    int thrust = ENGINE_STEP * ship.throttle / 1000;
    int dvx = nearest(thrust * sine, 1000000);
    int dvy = nearest(thrust * cosine, 1000000) - GRAVITY_STEP;
    int64_t dx = 2LL * ship.vx + dvx;
    int64_t dy = 2LL * ship.vy + dvy;
    if (ship.y + dy <= 0) {
        /* Use the fraction of this tick before crossing the contact plane. */
        ship.x += dx * ship.y / -dy;
        ship.vx += (int)(dvx * ship.y / -dy);
        ship.vy += (int)(dvy * ship.y / -dy);
        ship.y = 0;
        ship.status = touchdown();
    } else {
        ship.x += dx;
        ship.y += dy;
        ship.vx += dvx;
        ship.vy += dvy;
        if (ship.tick >= LAST_TICK || ship.y > 350000LL * POS_PER_MM ||
            ship.x < -260000LL * POS_PER_MM || ship.x > 260000LL * POS_PER_MM)
            ship.status = FLIGHT_LOST;
    }
    if (ship.status) ship.throttle = 0;
    return ship.status;
}

static int score(void)
{
    if (ship.status != FLIGHT_LANDED) return 0;
    const struct Mission *m = &missions[ship.mission];
    return 1000 - 240 * magnitude(nearest(ship.x, POS_PER_MM)) / PAD_MARGIN
                - 220 * magnitude(nearest(ship.vy, 1000)) / m->down
                - 140 * magnitude(nearest(ship.vx, 1000)) / m->side
                - 100 * magnitude(ship.tilt) / m->tilt
                - 150 * (m->fuel - ship.fuel) / m->fuel;
}

int flight_get(int field)
{
    const struct Mission *m = &missions[ship.mission];
    switch (field) {
    case FLIGHT_TICK: return ship.tick;
    case FLIGHT_X: return nearest(ship.x, POS_PER_MM);
    case FLIGHT_Y: return nearest(ship.y, POS_PER_MM);
    case FLIGHT_VX: return nearest(ship.vx, 1000);
    case FLIGHT_VY: return nearest(ship.vy, 1000);
    case FLIGHT_TILT: return ship.tilt;
    case FLIGHT_FUEL: return (ship.fuel * 1000 + m->fuel - 1) / m->fuel;
    case FLIGHT_STATUS: return ship.status;
    case FLIGHT_SCORE: return score();
    case FLIGHT_X_LIMIT: return PAD_MARGIN;
    case FLIGHT_VY_LIMIT: return m->down;
    case FLIGHT_VX_LIMIT: return m->side;
    case FLIGHT_TILT_LIMIT: return m->tilt;
    case FLIGHT_THRUST: return ship.throttle;
    case FLIGHT_STOP_DISTANCE: return stop_distance();
    case FLIGHT_MISSION: return ship.mission;
    default: return -1;
    }
}

/* Mix numeric words explicitly, independent of struct padding, native
 * endian order, and sign extension. Hidden state matters on future ticks. */
uint32_t flight_hash(void)
{
    uint32_t h = 2166136261u;
    const uint32_t words[] = {
        (uint32_t)ship.mission, (uint32_t)ship.tick,
        (uint32_t)ship.x, (uint32_t)((uint64_t)ship.x >> 32),
        (uint32_t)ship.y, (uint32_t)((uint64_t)ship.y >> 32),
        (uint32_t)ship.vx, (uint32_t)ship.vy, (uint32_t)ship.tilt,
        (uint32_t)ship.rate, (uint32_t)ship.fuel,
        (uint32_t)ship.throttle, (uint32_t)ship.status
    };
    for (unsigned i = 0; i < sizeof words / sizeof words[0]; ++i)
        h = (h ^ words[i]) * 16777619u;
    return h;
}
