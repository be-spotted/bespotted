const CANONICAL_HOST = 'be-spotted.org';
const PUBLIC_HOSTS = new Set([CANONICAL_HOST, `www.${CANONICAL_HOST}`]);

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (
      PUBLIC_HOSTS.has(url.hostname) &&
      (url.protocol !== 'https:' || url.hostname !== CANONICAL_HOST)
    ) {
      url.protocol = 'https:';
      url.hostname = CANONICAL_HOST;
      url.port = '';
      return Response.redirect(url.toString(), 308);
    }
    return env.ASSETS.fetch(request);
  },
};
