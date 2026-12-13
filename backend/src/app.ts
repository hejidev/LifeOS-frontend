import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import hpp from "hpp";
import cookieParser from "cookie-parser";

import { prisma } from "./config/prisma";
import { redis } from "./config/redis";

import { env } from "./config/env";
// import * as utilitiesController from "./controllers/utilities.controller";
import authRoutes from "./routes/auth.routes";
import oauthRoutes from "./routes/oauth.routes";
import staffAuthRoutes from "./routes/staff-auth.routes";
import userRoutes from "./routes/user.routes";
import overviewRoutes from "./routes/overview.routes";
import taskRoutes from "./routes/task.routes";
import noteRoutes from "./routes/note.routes";
import habitRoutes from "./routes/habit.routes";
import healthRoutes from "./routes/health.routes";
import financeRoutes from "./routes/finance.routes";
import studyRoutes from "./routes/study.routes";
import documentsRoutes from "./routes/documents.routes";
import careerRoutes from "./routes/career.routes";
import vaultRoutes from "./routes/vault.routes";
import familyRoutes from "./routes/family.routes";
import merchantRoutes from "./routes/merchant.routes";
import staffRoutes from "./routes/staff.routes";
import staffPortalRoutes from "./routes/staff-portal.routes";
import staffPosRoutes from "./routes/staff-pos.routes";
import staffShiftPortalRoutes from "./routes/staff-shift-portal.routes";
import storeRoutes from "./routes/store.routes";
import chatRoutes from "./routes/chat.routes";
import operationsRoutes from "./routes/operations.routes";

import * as socialProfileService from "./services/social-profile.service";
import { consumeLimit } from "./lib/rate-limit";

import businessRoutes from "./routes/business.routes";
import settingsRoutes from "./routes/settings.routes";
import billingRoutes from "./routes/billing.routes";
import * as billingController from "./controllers/billing.controller";
import aiWritingRoutes from "./routes/ai-writing.routes";
import aiImageRoutes from "./routes/ai-image.routes";
import calendarRoutes from "./routes/calendar.routes";
import goalRoutes from "./routes/goal.routes";
import aiAssistantRoutes from "./routes/ai-assistant.routes";
import converterRoutes from "./routes/converter.routes";
import utilitiesRoutes from "./routes/utilities.routes";
import emergencyRoutes from "./routes/emergency.routes";
import notificationRoutes from "./routes/notification.routes";
import platformAdminRoutes from "./routes/platform-admin.routes";
import adminManagementRoutes from "./routes/admin-management.routes";
import broadcastRoutes from "./routes/broadcast.routes";
import cmsRoutes from "./routes/cms.routes";
import dmRoutes from "./routes/dm.routes";
import twoFactorRoutes from "./routes/two-factor.routes";
import securityRoutes from "./routes/security.routes";
import contactSubmissionRoutes from "./routes/contact-submission.routes";
import siteContentRoutes from "./routes/site-content.routes";
import { startTrafficRecorder, trafficMiddleware } from "./services/traffic.service";
import pingRoutes from "./routes/ping.routes";
import platformToolsRoutes from "./routes/platform-tools.routes";

import * as emergencyController from "./controllers/emergency.controller";
import { publicUnlockSchema } from "./validators/emergency.validator";
import * as familyController from "./controllers/family.controller";
import { validate } from "./middlewares/validate.middleware";
import { acceptInviteSchema } from "./validators/family.validator";

import saleReturnRoutes from "./routes/sale-return.routes";
import storeCreditRoutes from "./routes/store-credit.routes";
import inventoryRoutes from "./routes/inventory.routes";

import familySpaceRoutes from "./routes/family-space.routes";

import financeExtrasRoutes from "./routes/finance-extras.routes";


import discoverRoutes from "./routes/discover.routes";
import unsubscribeRoutes from "./routes/unsubscribe.routes";
import paymentConfirmationRoutes from "./routes/payment-confirmation.routes";

import refundRequestRoutes from "./routes/refund-request.routes";

import purchasingRoutes from "./routes/purchasing.routes";
import stocktakeRoutes from "./routes/stocktake.routes";

import { errorHandler } from "./middlewares/errorHandler.middleware";
import { startCronJobs } from "./config/cron";

import { FREE_USES_PER_TOOL, MERCHANT_PLANS, PLANS } from "./config/plan";

const app = express();

app.use(trafficMiddleware);

app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({
  origin: [
    env.FRONTEND_URL,
    "http://localhost:3000",
    "https://life-os-vert-ten.vercel.app",
    "https://www.lifeos.com.ng"
  ],
  credentials: true
}));

app.post("/api/billing/webhook", express.raw({ type: "application/json" }), billingController.webhook);

app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(hpp());
app.use(compression());

app.get("/health", (_req, res) => res.json({ status: "ok" }));

const within = <T,>(promise: Promise<T>, ms: number) =>
  Promise.race([promise, new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error("timeout")), ms).unref())]);

app.get("/ready", async (_req, res) => {
  const started = Date.now();
  const check = (run: () => Promise<unknown>) => within(run(), 3000).then(() => true, () => false);
  const [database, cache] = await Promise.all([check(() => prisma.$queryRaw`SELECT 1`), check(() => redis.ping())]);
  const ok = database && cache;
  res.status(ok ? 200 : 503).json({ status: ok ? "ready" : "degraded", database, cache, ms: Date.now() - started, uptimeSeconds: Math.round(process.uptime()) });
});

app.post("/api/emergency/public/:token", validate(publicUnlockSchema), emergencyController.getPublic);
app.get("/api/family/invites/:token", familyController.getInvite);
app.post("/api/family/invites/accept", validate(acceptInviteSchema), familyController.acceptInvite);

app.get("/api/public/social-profile/:slug", async (req, res, next) => {
  try {
    const forwarded = String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim();
    const ip = forwarded || req.ip || "unknown";
    await consumeLimit(`rl:social-public:${ip}`, 120, 60, "Too many requests.");
    const profile = await socialProfileService.getPublicProfile(req.params.slug, {
      ip,
      userAgent: req.get("user-agent") ?? undefined,
      referrer: req.get("referer") ?? undefined,
    });
    res.json(profile);
  } catch (err) {
    next(err);
  }
});

app.get("/api/public/plans", (_req, res) => {
  const shape = (plan: { name: string; priceLabelMonthly: string; priceLabelYearly: string; description: string; staffLimit?: number }) => ({
    name: plan.name,
    priceLabelMonthly: plan.priceLabelMonthly,
    priceLabelYearly: plan.priceLabelYearly,
    description: plan.description,
    ...(plan.staffLimit !== undefined && { staffLimit: Number.isFinite(plan.staffLimit) ? plan.staffLimit : null }),
  });

  res.setHeader("Cache-Control", "public, max-age=300, s-maxage=300");
  res.json({
    freeUsesPerTool: FREE_USES_PER_TOOL,
    user: Object.fromEntries(Object.entries(PLANS).map(([key, plan]) => [key, shape(plan)])),
    merchant: Object.fromEntries(Object.entries(MERCHANT_PLANS).map(([key, plan]) => [key, shape(plan)])),
  });
});

app.use("/api/public/unsubscribe", unsubscribeRoutes);

// Auth-layer routers — no evidence these shadow anything, left in place
app.use("/api", authRoutes);
app.use("/api", oauthRoutes);
app.use("/api", staffAuthRoutes);
app.use("/api", userRoutes);

app.use("/api", pingRoutes);

// Every router with its OWN specific prefix — must be tried before the
// generic "/api" block below, or Express's prefix-matching lets the
// generic block's blanket requireAuth intercept these requests first.
app.use("/api/sale-returns", saleReturnRoutes);
app.use("/api/inventory", inventoryRoutes);
app.use("/api/store-credit", storeCreditRoutes);
app.use("/api/payment-confirmation", paymentConfirmationRoutes);
app.use("/api/refund-requests", refundRequestRoutes);
app.use("/api/purchasing", purchasingRoutes);
app.use("/api/stocktakes", stocktakeRoutes);
app.use("/api/discover", discoverRoutes);
app.use("/api/merchant", merchantRoutes);
app.use("/api/merchant/staff", staffRoutes);
app.use("/api/staff-portal", staffPortalRoutes);
app.use("/api/staff-pos", staffPosRoutes);
app.use("/api/my-shifts", staffShiftPortalRoutes);
app.use("/api/stores", storeRoutes);
app.use("/api/family-space", familySpaceRoutes);

app.use("/api", chatRoutes);
app.use("/api", operationsRoutes);
app.use("/api/business", businessRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/platform-admin", platformAdminRoutes);
app.use("/api/admin-management", adminManagementRoutes);
app.use("/api/platform-tools", platformToolsRoutes);
app.use("/api/broadcast", broadcastRoutes);
app.use("/api/cms", cmsRoutes);
app.use("/api/messages", dmRoutes);
app.use("/api/2fa", twoFactorRoutes);
app.use("/api/security", securityRoutes);
app.use("/api/contact-submissions", contactSubmissionRoutes);
app.use("/api/site-content", siteContentRoutes);
app.use("/api/calendar", calendarRoutes);
app.use("/api/goals", goalRoutes);
app.use("/api/ai-assistant", aiAssistantRoutes);
app.use("/api", habitRoutes);

// Generic "/api" block — anything landing here didn't match a more
// specific prefix above, so it's safe for these to apply blanket auth.
app.use("/api/finance", financeExtrasRoutes);
app.use("/api", overviewRoutes);
app.use("/api", taskRoutes);
app.use("/api", noteRoutes);
app.use("/api", healthRoutes);
app.use("/api", financeRoutes);
app.use("/api", studyRoutes);
app.use("/api", documentsRoutes);
app.use("/api", careerRoutes);
app.use("/api", vaultRoutes);
app.use("/api", familyRoutes);
app.use("/api", billingRoutes);
app.use("/api", aiWritingRoutes);
app.use("/api", aiImageRoutes);
app.use("/api", converterRoutes);
app.use("/api", utilitiesRoutes);
app.use("/api", emergencyRoutes);
app.use("/api", notificationRoutes);

app.use(errorHandler);

startCronJobs();
startTrafficRecorder();

export default app;