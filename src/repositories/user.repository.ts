import { db } from "../database/index.js";
import type { Prisma, User } from "../generated/prisma/client.js";

class UserRepository {
  public create(data: Prisma.UserCreateInput): Promise<User> {
    return db.user.create({ data });
  }

  public findById(id: string): Promise<User | null> {
    return db.user.findUnique({ where: { id } });
  }

  public findByEmail(email: string): Promise<User | null> {
    return db.user.findUnique({ where: { email } });
  }

  public update(id: string, data: Prisma.UserUpdateInput): Promise<User> {
    return db.user.update({ where: { id }, data });
  }

  public delete(id: string): Promise<User> {
    return db.user.delete({ where: { id } });
  }
}

export default UserRepository;
