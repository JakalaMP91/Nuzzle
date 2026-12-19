import { useState } from "react";
import { initialTasks, defaultTaskLanes, type HouseholdTask, type TaskLane, type TaskView } from "./model";

export function useTasksState() {
  const [tasks, setTasks] = useState<HouseholdTask[]>(initialTasks);
  const [taskLanes, setTaskLanes] = useState<TaskLane[]>(defaultTaskLanes);
  const [readTaskComments, setReadTaskComments] = useState<Record<string, string[]>>({});
  const [taskView, setTaskView] = useState<TaskView>("board");
  const [taskDialog, setTaskDialog] = useState(false);
  const [laneDialog, setLaneDialog] = useState(false);
  return {
    data: { tasks, setTasks, taskLanes, setTaskLanes },
    preferences: { readTaskComments, setReadTaskComments, taskView, setTaskView },
    navigation: { taskDialog, setTaskDialog, laneDialog, setLaneDialog },
  };
}
