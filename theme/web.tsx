// The theme is its stylesheets, loaded for their side effect: the page's CSP refuses inline styles.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import "./theme.module.css";
import "./frame.module.css";
import "./transcript.module.css";
import "./composer.module.css";
import "./head.module.css";
import "./changes.module.css";
import "./requests.module.css";

export default defineFacet(() => {});
