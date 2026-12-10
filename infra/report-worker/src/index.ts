// Keep the Worker entry point limited to the runtime handler export.
import { handle, type Env } from './handler';

export default { fetch: (req: Request, env: Env) => handle(req, env) };
