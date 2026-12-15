#include "flight.h"
#include <assert.h>
#include <limits.h>
#include <stdio.h>

static void check_terminal(int status)
{
    uint32_t final = flight_hash();
    assert(flight_get(FLIGHT_STATUS) == status);
    assert(flight_get(FLIGHT_THRUST) == 0);
    assert(flight_step(7) == status);
    assert(flight_hash() == final);
}

static void hold(int ticks, int mask)
{
    for (int i = 0; i < ticks; ++i)
        if (flight_step(mask) != FLIGHT_FLYING) break;
}

static void check_touchdowns(void)
{
    flight_reset(2);
    hold(4500, 0);
    check_terminal(FLIGHT_OFF_PAD);
    flight_reset(1);
    hold(480, 0);
    hold(190, FLIGHT_BURN);
    hold(4500, 0);
    check_terminal(FLIGHT_DRIFT);
    flight_reset(0);
    hold(480, 0);
    hold(175, FLIGHT_BURN);
    hold(4500, FLIGHT_RIGHT);
    check_terminal(FLIGHT_TIPPED);

    /* A one-tick delay changes the outcome, while both are valid runs. */
    flight_reset(0);
    hold(487, 0);
    hold(4500, FLIGHT_BURN);
    check_terminal(FLIGHT_LANDED);
    assert(flight_get(FLIGHT_VY) == -4254);
    flight_reset(0);
    hold(488, 0);
    hold(4500, FLIGHT_BURN);
    check_terminal(FLIGHT_HARD);
    assert(flight_get(FLIGHT_VY) == -4879);
}

static void check_engine_cutoff(void)
{
    flight_reset(0);
    for (int i = 0; i < 4500 && flight_get(FLIGHT_FUEL) > 0; ++i) {
        int mask = flight_get(FLIGHT_VY) < 0 ? FLIGHT_BURN : 0;
        assert(flight_step(mask) == FLIGHT_FLYING);
    }
    assert(flight_get(FLIGHT_FUEL) == 0);
    int before = flight_get(FLIGHT_VY);
    assert(flight_step(FLIGHT_BURN) == FLIGHT_FLYING);
    assert(flight_get(FLIGHT_THRUST) == 0 && flight_get(FLIGHT_VY) < before);
    hold(4500, FLIGHT_BURN);
    check_terminal(FLIGHT_HARD);
}

static void check_bounds(void)
{
    uint32_t seed = 37u;
    for (int n = 0; n < 180; ++n) {
        flight_reset(n % 3);
        int fuel = 1000;
        int status = FLIGHT_FLYING;
        int mask = 0;
        for (int i = 1; i <= 4500 && !status; ++i) {
            if (i % 17 == 1) {
                seed = seed * 1664525u + 1013904223u;
                mask = (int)(seed >> 29);
            }
            status = flight_step(mask);
            assert(status >= 0 && status <= FLIGHT_LOST);
            assert(flight_get(FLIGHT_TICK) == i);
            assert(flight_get(FLIGHT_FUEL) <= fuel);
            fuel = flight_get(FLIGHT_FUEL);
            assert(fuel >= 0 && flight_get(FLIGHT_Y) >= 0);
            assert(flight_get(FLIGHT_STOP_DISTANCE) >= 0);
            assert(flight_get(FLIGHT_SCORE) >= 0 && flight_get(FLIGHT_SCORE) <= 1000);
            assert(flight_get(FLIGHT_TILT) >= -24000 && flight_get(FLIGHT_TILT) <= 24000);
        }
        assert(status != FLIGHT_FLYING);
        check_terminal(status);
    }
}

int main(void)
{
    flight_reset(0);
    uint32_t initial = flight_hash();
    assert(flight_step(INT_MIN) == -1 && flight_step(8) == -1);
    assert(flight_get(-1) == -1 && flight_get(16) == -1);
    assert(flight_hash() == initial);
    for (int i = 0; i < 50; ++i)
        assert(flight_step(0) == FLIGHT_FLYING);
    assert(flight_get(FLIGHT_TICK) == 50);
    assert(flight_get(FLIGHT_Y) == 145190);
    assert(flight_get(FLIGHT_VY) == -5620);
    assert(flight_get(FLIGHT_FUEL) == 1000);
    assert(flight_get(FLIGHT_STOP_DISTANCE) > 2800);
    hold(4500, 0);
    check_terminal(FLIGHT_HARD);
    assert(flight_get(FLIGHT_SCORE) == 0 && flight_get(FLIGHT_Y) == 0);

    flight_reset(-1);
    assert(flight_hash() == initial);
    flight_reset(INT_MAX);
    assert(flight_hash() == initial);
    for (int i = 1; i <= 4; ++i) {
        flight_step(FLIGHT_BURN | FLIGHT_LEFT | FLIGHT_RIGHT);
        assert(flight_get(FLIGHT_THRUST) == 250*i);
        assert(flight_get(FLIGHT_TILT) == 0);
    }
    hold(4500, FLIGHT_BURN);
    check_terminal(FLIGHT_LOST);

    flight_reset(0);
    for (int i = 0; i < 50; ++i)
        flight_step(FLIGHT_LEFT | FLIGHT_BURN);
    int x = flight_get(FLIGHT_X);
    int vx = flight_get(FLIGHT_VX);
    int vy = flight_get(FLIGHT_VY);
    int tilt = flight_get(FLIGHT_TILT);
    assert(x < 0 && vx < 0 && tilt < -22000 && tilt >= -24000);
    flight_reset(0);
    for (int i = 0; i < 50; ++i)
        flight_step(FLIGHT_RIGHT | FLIGHT_BURN);
    assert(x == -flight_get(FLIGHT_X) && vx == -flight_get(FLIGHT_VX));
    assert(vy == flight_get(FLIGHT_VY) && tilt == -flight_get(FLIGHT_TILT));
    for (int i = 0; i < 100; ++i)
        flight_step(0);
    assert(flight_get(FLIGHT_TILT) == 0 && flight_get(FLIGHT_THRUST) == 0);
    assert(flight_get(FLIGHT_VX) > 0);
    check_touchdowns();
    check_engine_cutoff();
    check_bounds();
    puts("Flight controls, gravity, symmetry, fuel, all outcomes and 180 seeded runs passed");
    return 0;
}
