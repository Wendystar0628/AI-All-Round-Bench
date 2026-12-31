"""Unquantized evidence for practice, post-run diagnostics and deterministic replay."""
import numpy as np

from . import loads, robot

BIKE_FIELDS = ("front_N", "rear_N", "front_s", "rear_s")


class Measurements:
    """Record mechanics only. The judge never reads a controller-supplied log."""
    def __init__(self,world):
        self.world = world
        end = world.max_ms+1
        self.raw = np.empty((end+249,len(loads.CHANNELS)),dtype="<f8")
        self.ratio = np.empty((end,4),dtype="<f8")
        self.twist = np.empty((end,6),dtype="<f8")
        self.bike = np.empty((end,len(BIKE_FIELDS)),dtype="<f8") if world.bike else None
        sensor = world.sensors.loads
        self.raw[:250] = np.roll(sensor.history,-sensor.index,axis=0)
        self.sample()

    def sample(self):
        w = self.world
        t, s = w.time_ms, w.servo
        q = w.data.qpos
        sensor = w.sensors.loads
        self.raw[t+249] = sensor.history[sensor.index-1]
        self.ratio[t] = s.used
        self.twist[t] = q[s.rotor_q] - q[s.link_q]
        if w.bike:
            b = w.bike
            # Both forces and axle stations refer to the same solver pose.
            self.bike[t] = (*b.normal,*b.hint)

    def arrays(self):
        n = self.world.time_ms+1
        columns = dict(channels=np.array(loads.CHANNELS), limb=self.raw[:n+249],
                       time_ms=np.arange(n,dtype=np.int32), paired_ratio=self.ratio[:n],
                       twist=self.twist[:n], sea_axes=np.array(robot.SEA,dtype=np.int32))
        if self.bike is not None:
            columns.update(equipment=self.bike[:n],equipment_fields=np.array(BIKE_FIELDS))
        return columns
