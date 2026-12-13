import { SetMetadata } from '@nestjs/common';

export const THROTTLE_LIMIT_KEY = 'throttle:limit';
export const THROTTLE_TTL_KEY = 'throttle:ttl';
export const SKIP_THROTTLE_KEY = 'throttle:skip';

/**
 * Custom rate limit decorator: specifies request limit and window (in seconds)
 * for a specific controller or handler.
 */
export const Throttle = (limit: number, ttlSeconds: number = 60) => {
  return (target: any, key?: string | symbol, descriptor?: TypedPropertyDescriptor<any>) => {
    if (descriptor) {
      SetMetadata(THROTTLE_LIMIT_KEY, limit)(target, key!, descriptor);
      SetMetadata(THROTTLE_TTL_KEY, ttlSeconds)(target, key!, descriptor);
    } else {
      SetMetadata(THROTTLE_LIMIT_KEY, limit)(target);
      SetMetadata(THROTTLE_TTL_KEY, ttlSeconds)(target);
    }
  };
};

/**
 * Excludes a route or controller from rate limiting.
 */
export const SkipThrottle = () => SetMetadata(SKIP_THROTTLE_KEY, true);
