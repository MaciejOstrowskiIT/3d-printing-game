/** Worker entry point. Only the default export may live here: workerd treats every named export of the entry module
 *  as a handler and refuses to start otherwise. The logic and its tests use ./handler. */
import { handle, type Env } from './handler';

export default { fetch: (req: Request, env: Env) => handle(req, env) };
