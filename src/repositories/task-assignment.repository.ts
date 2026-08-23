import { db } from "../database/index.js";
import type { Prisma, TaskAssignment } from "../generated/prisma/client.js";

type Client = Prisma.TransactionClient | typeof db;

class TaskAssignmentRepository {
  public async isAssignee(taskId: string, assigneeId: string): Promise<boolean> {
    const assignment = await db.taskAssignment.findUnique({
      where: { taskId_assigneeId: { taskId, assigneeId } },
    });
    return assignment !== null;
  }

  public addAssignee(
    taskId: string,
    organizationId: string,
    assigneeId: string,
    client: Client = db,
  ): Promise<TaskAssignment> {
    return client.taskAssignment.create({ data: { taskId, organizationId, assigneeId } });
  }
}

export default TaskAssignmentRepository;
