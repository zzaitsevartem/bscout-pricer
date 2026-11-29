export const BETA_MODE = /^(1|yes|y|on|true|t)$/i.test(process.env.NEXT_PUBLIC_BETA_MODE ?? '');
