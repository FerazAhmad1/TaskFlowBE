import { db } from "../database/index.js";
import type { TaskAssignment } from "../generated/prisma/client.js";

class TaskAssignmentRepository {
  public async isAssignee(taskId: string, assigneeId: string): Promise<boolean> {
    const assignment = await db.taskAssignment.findUnique({
      where: { taskId_assigneeId: { taskId, assigneeId } },
    });
    return assignment !== null;
  }

  public addAssignee(taskId: string, organizationId: string, assigneeId: string): Promise<TaskAssignment> {
    return db.taskAssignment.create({ data: { taskId, organizationId, assigneeId } });
  }
}

export default TaskAssignmentRepository;
