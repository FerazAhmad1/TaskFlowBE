import { db } from "../database/index.js";
import type { OrgMember } from "../generated/prisma/client.js";

class OrgMemberRepository {
  public findByUserId(userId: string): Promise<OrgMember[]> {
    return db.orgMember.findMany({ where: { userId } });
  }

  public async isMember(userId: string, organizationId: string): Promise<boolean> {
    const membership = await db.orgMember.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
    });
    return membership !== null;
  }
}

export default OrgMemberRepository;
