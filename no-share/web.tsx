import { defineFacet } from "@earendil-works/pi-roam/v1";
// Loaded for its side effect: the stylesheet hides the sharing controls. The page's CSP refuses inline styles.
import "./no-share.module.css";

export default defineFacet(() => {});
