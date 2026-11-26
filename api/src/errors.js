/** Every error leaves the API as `{ error: { code, message } }`. */
export function sendError(reply, status, code, message) {
  return reply.code(status).send({ error: { code, message } });
}
