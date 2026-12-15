#ifndef LATE_BURN_FLIGHT_H
#define LATE_BURN_FLIGHT_H

#include <stdint.h>

enum FlightInput {
    FLIGHT_BURN = 1, FLIGHT_LEFT = 2, FLIGHT_RIGHT = 4
};

enum FlightStatus {
    FLIGHT_FLYING, FLIGHT_LANDED, FLIGHT_OFF_PAD, FLIGHT_HARD,
    FLIGHT_DRIFT, FLIGHT_TIPPED, FLIGHT_LOST
};

enum FlightField {
    FLIGHT_TICK, FLIGHT_X, FLIGHT_Y, FLIGHT_VX, FLIGHT_VY, FLIGHT_TILT,
    FLIGHT_FUEL, FLIGHT_STATUS, FLIGHT_SCORE, FLIGHT_X_LIMIT, FLIGHT_VY_LIMIT,
    FLIGHT_VX_LIMIT, FLIGHT_TILT_LIMIT, FLIGHT_THRUST, FLIGHT_STOP_DISTANCE,
    FLIGHT_MISSION
};

/* Reset before stepping. Only masks 0..7 advance the 50 Hz clock. */
void flight_reset(int mission);
int flight_step(int mask);
int flight_get(int field);
uint32_t flight_hash(void);

#endif
