declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    AI?: { run(model: string, input: Record<string, unknown>): Promise<unknown> };
    NEST_ACCESS_TEAM_DOMAIN?: string;
    NEST_ACCESS_AUDIENCE?: string;
    NEST_ALLOWED_EMAILS?: string;
    NEST_COMMENT_AUTHORS?: string;
    HA_ENABLED?: string;
    HA_URL?: string;
    HA_TOKEN?: string;
    HA_ALLOWED_ENTITIES?: string;
    APP_CONTROL_ORIGIN?: string;
    HA_TRUSTED_ORIGIN?: string;
    HA_CONTROL_LIGHTS?: string;
    HA_CONTROL_MEDIA?: string;
    HA_CONTROL_COFFEE?: string;
    HA_VACUUM?: string;
    HA_MUSIC_ASSISTANT?: string;
    HA_MUSIC_USERS?: string;
    HA_CONTROL_USERS?: string;
    HA_VPC?: { fetch(resource: string, init: RequestInit): Promise<Response> };
    NEST_VAPID_PUBLIC_KEY?: string;
    NEST_VAPID_PRIVATE_KEY?: string;
    NEST_VAPID_SUBJECT?: string;
  }
}
