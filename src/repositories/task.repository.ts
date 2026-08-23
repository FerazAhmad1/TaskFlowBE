import { db } from "../database/index.js";
import type { Prisma, Task, Status, Priority } from "../generated/prisma/client.js";
import type { ListTasksQuery } from "../schemas/task.schema.js";

class TaskRepository {
  public create(data: Prisma.TaskUncheckedCreateInput): Promise<Task> {
    return db.task.create({ data });
  }

  public findById(id: string): Promise<Task | null> {
    return db.task.findUnique({ where: { id } });
  }

  public findMany(params: ListTasksQuery & { organizationId: string }): Promise<[Task[], number]> {
    const where: Prisma.TaskWhereInput = {
      organizationId: params.organizationId,
      ...(params.includeDeleted ? {} : { deletedAt: null }),
      ...(params.search ? { title: { contains: params.search, mode: "insensitive" } } : {}),
      ...(params.projectId ? { projectId: params.projectId } : {}),
      ...(params.status ? { status: params.status as Status } : {}),
      ...(params.priority ? { priority: params.priority as Priority } : {}),
      ...(params.reporterId ? { reporterId: params.reporterId } : {}),
      ...(params.assigneeId ? { assignments: { some: { assigneeId: params.assigneeId } } } : {}),
    };

    return Promise.all([
      db.task.findMany({
        where,
        orderBy: { [params.sortBy]: params.sortOrder },
        skip: (params.page - 1) * params.limit,
        take: params.limit,
      }),
      db.task.count({ where }),
    ]);
  }

  public update(id: string, organizationId: string, data: Prisma.TaskUncheckedUpdateInput): Promise<Task> {
    return db.task.update({ where: { id_organizationId: { id, organizationId } }, data });
  }

  public softDelete(id: string, organizationId: string): Promise<Task> {
    return db.task.update({
      where: { id_organizationId: { id, organizationId } },
      data: { deletedAt: new Date() },
    });
  }
}

export default TaskRepository;
