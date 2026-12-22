/** Cloudflare Worker entry: HTTP (Hono app) + cron (outbox, refunds, expiry, pruning). */
import { app } from './app';
import { assertConfig, type Env } from './env';
import { runScheduled } from './jobs/scheduled';
import { createLogger } from './lib/log';

export default {
  fetch: app.fetch,

  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const log = createLogger({ request_id: `cron-${controller.scheduledTime}`, environment: env.ENVIRONMENT, cron: controller.cron });
    try {
      assertConfig(env);
    } catch (err) {
      log.error('cron.misconfigured', { error: err as Error });
      return;
    }
    ctx.waitUntil(runScheduled(env, log, new Date(controller.scheduledTime)));
  },
} satisfies ExportedHandler<Env>;
