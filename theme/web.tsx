import { defineFacet } from "@earendil-works/pi-roam/v1";
// Loaded for their side effect: the stylesheets re-map Elanor's design tokens and restyle the sidebar's head, the
// Changes pane and the cards with which agents ask. The page's CSP refuses inline styles.
import "./theme.module.css";
import "./head.module.css";
import "./changes.module.css";
import "./requests.module.css";

export default defineFacet(() => {});
