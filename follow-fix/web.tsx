import { defineFacet } from "@earendil-works/pi-roam/v1";
import { pageHold } from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { ignoreAccidentalWheel } from "./accidental-wheel.ts";

export default defineFacet((_host, self) => {
	pageHold(self, FollowFixHold);
});

function FollowFixHold() {
	useEffect(ignoreAccidentalWheel, []);
	return null;
}
