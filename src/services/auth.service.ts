import bcrypt from "bcrypt";
import UserRepository from "../repositories/user.repository.js";
import OrgMemberRepository from "../repositories/org-member.repository.js";
import TokenService from "./token.service.js";
import AppError from "../errors/app-error.js";
import { redis } from "../database/redis.js";
import type { LoginInput, RegisterInput } from "../schemas/auth.schema.js";

const SALT_ROUNDS = 12;

class AuthService {
  private readonly ACTIVE_ORG_TTL_SECONDS = 8 * 60 * 60;

  constructor(
    private readonly userRepository: UserRepository = new UserRepository(),
    private readonly tokenService: TokenService = new TokenService(),
    private readonly orgMemberRepository: OrgMemberRepository = new OrgMemberRepository(),
  ) {}

  public async register(input: RegisterInput) {
    const existingUser = await this.userRepository.findByEmail(input.email);
    if (existingUser) {
      throw new AppError(409, "Email is already registered");
    }

    const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);

    const user = await this.userRepository.create({
      name: input.name,
      email: input.email,
      passwordHash,
    });

    const tokens = this.tokenService.generateTokenPair({
      sub: user.id,
      email: user.email,
    });

    const {
      passwordHash: _passwordHash,
      lastPasswordChangeAt,
      ...safeUser
    } = user;
    return { user: safeUser, ...tokens };
  }

  public async login(input: LoginInput) {
    const user = await this.userRepository.findByEmail(input.email);
    if (!user) {
      throw new AppError(401, "Invalid email or password");
    }

    const isPasswordValid = await bcrypt.compare(
      input.password,
      user.passwordHash,
    );
    if (!isPasswordValid) {
      throw new AppError(401, "Invalid email or password");
    }

    const organizationId = await this.resolveActiveOrganizationId(user.id);

    const tokens = this.tokenService.generateTokenPair({
      sub: user.id,
      email: user.email,
      ...(organizationId ? { organizationId } : {}),
    });

    const { passwordHash: _passwordHash, ...safeUser } = user;
    return { user: safeUser, ...tokens };
  }

  public async refresh(refreshToken: string) {
    let payload;
    try {
      payload = this.tokenService.verifyRefreshToken(refreshToken);
    } catch {
      throw new AppError(401, "Invalid or expired refresh token");
    }

    const { sub: userId, email, organizationId } = payload;

    if (organizationId) {
      const isMember = await this.orgMemberRepository.isMember(
        userId,
        organizationId,
      );
      if (!isMember) {
        throw new AppError(
          403,
          "You no longer have access to this organization",
        );
      }
    }

    const tokens = this.tokenService.generateTokenPair({
      sub: userId,
      email,
      ...(organizationId ? { organizationId } : {}),
    });

    return tokens;
  }

  public async logout(userId: string): Promise<void> {
    await this.userRepository.update(userId, { logoutTimestamp: new Date() });
  }

  private async resolveActiveOrganizationId(
    userId: string,
  ): Promise<string | undefined> {
    const cacheKey = `user:${userId}:activeOrg`;

    try {
      const cached = await redis.get(cacheKey);
      if (cached) return cached;
    } catch (err) {
      console.error("Redis read failed, falling back to DB", err);
    }

    const memberships = await this.orgMemberRepository.findByUserId(userId);
    if (memberships.length === 0) {
      return undefined;
    }

    const randomIndex = Math.floor(Math.random() * memberships.length);
    const organizationId = memberships[randomIndex]!.organizationId;

    try {
      await redis.setex(cacheKey, this.ACTIVE_ORG_TTL_SECONDS, organizationId);
    } catch (err) {
      console.error("Redis write failed, continuing without cache", err);
    }

    return organizationId;
  }
}

export default AuthService;
