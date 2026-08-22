import express from "express";
import { register, login, logout, refresh } from "../controllers/auth";
import validate from "../middlewares/validate";
import authenticate from "../middlewares/authenticate";
import { registerSchema, loginSchema, refreshSchema } from "../schemas/auth.schema";
const router = express.Router();

router.post("/register", validate(registerSchema), register);
router.post("/login", validate(loginSchema), login);
router.post("/refresh", validate(refreshSchema), refresh);
router.post("/logout", authenticate, logout);

export default router;
