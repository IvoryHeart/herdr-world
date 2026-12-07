// @world-browser-suite
import { registerConcurrentContextsTest } from "./testing/concurrentContextsAcceptance";

// Each width is its own file so each fits the browser file budget (#1773).
registerConcurrentContextsTest(1440);
