// Draws around a part of Pi Roam's page: `Ours` in the place of a component token's own component, which it gets as
// `BuiltIn`. A replacement hides what it replaces, so that is taken from the page's registry before ours stands there
// (after `wrapPart` of Ultimate, MIT, https://github.com/HazAT/ultimate). An error in ours leaves the built-in part
// alone: Pi Roam puts no boundary around a plugin's component, so one bad row would take the whole app along.
// Used by `../attention` too. One replacement stands at a time (the first by plugin name), so each of ours carries the
// built-in part it draws around, for the other to draw around as well: neither ever holds the other's component.

import { contribute, type FacetHost, type PiRoamPrincipal, reportError } from "@earendil-works/pi-roam/v1";
import { Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import { Component, type ComponentType, type ReactNode } from "react";

type Token<Props> = Parameters<typeof componentOf<Props>>[0];

export type Around<Props> = Props & { readonly BuiltIn: ComponentType<Props> };

/** The built-in part a component of ours draws around; the same symbol in every plugin's bundle. */
const BUILT_IN = Symbol.for("vantuh.built-in");

export function wrapPart<Props extends object>(
	host: FacetHost<PiRoamPrincipal>,
	name: string,
	token: Token<Props>,
	Ours: ComponentType<Around<Props>>,
): void {
	contribute(host, name, (self) => {
		const offered = self.registry(Components);
		const shown = self.writable<readonly ReturnType<typeof componentOf>[]>([]);
		let around: ComponentType<Props> | undefined;
		const wrap = (now: typeof offered.value) => {
			const found = now.get(token.name)?.value;
			if (found === undefined) return;
			const component = found.component as ComponentType<Props> & { readonly [BUILT_IN]?: ComponentType<Props> };
			const BuiltIn = found.replaces === true ? component[BUILT_IN] : component;
			if (BuiltIn === undefined || BuiltIn === around) return;
			around = BuiltIn;
			const Wrapped = (props: Props) => (
				<Guard fallback={<BuiltIn {...props} />} what={`${name}: drawing around ${token.name}`}>
					<Ours {...props} BuiltIn={BuiltIn} />
				</Guard>
			);
			Object.assign(Wrapped, { [BUILT_IN]: BuiltIn });
			shown.set([componentOf(token, Wrapped, { replaces: true })]);
		};
		self.contribute(Components, shown);
		wrap(offered.value);
		self.on(offered, (event) => {
			if (event.kind === "value") wrap(event.value);
		});
	});
}

type GuardProps = { readonly what: string; readonly fallback: ReactNode; readonly children: ReactNode };

class Guard extends Component<GuardProps, { readonly broken: boolean }> {
	override state = { broken: false };

	static getDerivedStateFromError() {
		return { broken: true };
	}

	override componentDidCatch(error: unknown) {
		reportError(this.props.what, error);
	}

	override render() {
		return this.state.broken ? this.props.fallback : this.props.children;
	}
}
