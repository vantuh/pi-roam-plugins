import { defineFacet } from "@earendil-works/pi-roam/v1";
// Loaded for their side effect: the stylesheets re-map Elanor's design tokens and restyle the Changes pane. The page's
// CSP refuses inline styles.
import "./theme.module.css";
import "./changes.module.css";

export default defineFacet(() => {});
