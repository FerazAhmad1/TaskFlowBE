import jwt from "jsonwebtoken";

const ACCESS_TOKEN_EXPIRY = "15m";
const REFRESH_TOKEN_EXPIRY = "7d";
export const ACCESS_TOKEN_EXPIRY_SECONDS = 15 * 60;
export const REFRESH_TOKEN_EXPIRY_SECONDS = 7 * 24 * 60 * 60;

export interface TokenPayload {
  sub: string;
  email: string;
  organizationId?: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
  refreshTokenExpiresIn: number;
}

class TokenService {
  private readonly accessTokenSecret: string;
  private readonly refreshTokenSecret: string;

  constructor() {
    const accessTokenSecret = process.env.ACCESS_TOKEN_SECRET;
    const refreshTokenSecret = process.env.REFRESH_TOKEN_SECRET;

    if (!accessTokenSecret || !refreshTokenSecret) {
      throw new Error(
        "ACCESS_TOKEN_SECRET and REFRESH_TOKEN_SECRET environment variables must be set",
      );
    }

    this.accessTokenSecret = accessTokenSecret;
    this.refreshTokenSecret = refreshTokenSecret;
  }

  public generateAccessToken(payload: TokenPayload): string {
    return jwt.sign(payload, this.accessTokenSecret, { expiresIn: ACCESS_TOKEN_EXPIRY });
  }

  public generateRefreshToken(payload: TokenPayload): string {
    return jwt.sign(payload, this.refreshTokenSecret, { expiresIn: REFRESH_TOKEN_EXPIRY });
  }

  public generateTokenPair(payload: TokenPayload): TokenPair {
    return {
      accessToken: this.generateAccessToken(payload),
      refreshToken: this.generateRefreshToken(payload),
      accessTokenExpiresIn: ACCESS_TOKEN_EXPIRY_SECONDS,
      refreshTokenExpiresIn: REFRESH_TOKEN_EXPIRY_SECONDS,
    };
  }

  public verifyAccessToken(token: string) {
    return jwt.verify(token, this.accessTokenSecret) as jwt.JwtPayload & TokenPayload;
  }

  public verifyRefreshToken(token: string) {
    return jwt.verify(token, this.refreshTokenSecret) as jwt.JwtPayload & TokenPayload;
  }
}

export default TokenService;
