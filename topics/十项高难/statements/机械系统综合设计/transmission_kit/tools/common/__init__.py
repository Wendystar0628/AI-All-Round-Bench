"""CPU geometry checks shared by the precision motion tasks."""

from OCP.OSD import OSD_Parallel, OSD_ThreadPool

# CadQuery enables concurrent boolean operations by default. Share one OCCT worker.
OSD_Parallel.SetUseOcctThreads_s(True)
OSD_ThreadPool.DefaultPool_s(1).SetNbDefaultThreadsToLaunch(1)
