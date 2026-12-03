import { installOpenAiTelemetry } from '../_shared/openai-telemetry.mjs';
installOpenAiTelemetry('acrylic-auto-image');
import {installTransport} from './transport.mjs';
installTransport(globalThis.fetch.bind(globalThis));
await import('./worker.ts');
