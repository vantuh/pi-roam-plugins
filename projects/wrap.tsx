// The net under what our plugins put into Pi Roam's page, and drawing around a part of it. Pi Roam puts no boundary around
// a plugin's component in its composer, sidebar, chat or side panes, so one that throws would take the whole app along.
// `guarded` wraps a component to be added there: if it throws, only it is gone, or its stand-in shows.
// `wrapPart` draws around a part of Pi Roam's: `Ours` in the place of a component token's own component, which it gets as
// `BuiltIn`. A replacement hides what it replaces, so that is taken from the page's registry before ours stands there
// (after `wrapPart` of Ultimate, MIT, https://github.com/HazAT/ultimate). An error in ours leaves the built-in part
// alone. Pi Roam lets one replacement of a token stand at a time, so each plugin also contributes its `Ours` under a
// name of its own (a layer), and the first by plugin name replaces the token with all of them, one around the other: the
// first outermost, each one's `BuiltIn` what the rest make of the part.

import { contribute, type FacetHost, type PiRoamPrincipal, reportError } from "@earendil-works/pi-roam/v1";
import { Components, componentOf, ErrorLine, useMessages } from "@earendil-works/pi-roam/v1/web";
import { Component, type ComponentType, type ReactNode } from "react";
import { messages } from "./messages.ts";

type Token<Props> = Parameters<typeof componentOf<Props>>[0];

export type Around<Props> = Props & { readonly BuiltIn: ComponentType<Props> };

/** The built-in part a replacement of ours draws around; the same symbol in every plugin's bundle. */
const BUILT_IN = Symbol.for("vantuh.built-in");

export function wrapPart<Props extends object>(
	host: FacetHost<PiRoamPrincipal>,
	name: string,
	token: Token<Props>,
	Ours: ComponentType<Around<Props>>,
): void {
	const layers = `vantuh.layer:${token.name}:`;
	contribute(host, name, (self) => {
		const offered = self.registry(Components);
		const layer = componentOf<Around<Props>>({ name: layers + name }, Ours);
		const shown = self.writable([layer]);
		/** What the replacement was made of, while this plugin is the one to make it. */
		let made: readonly unknown[] = [];
		const wrap = (now: typeof offered.value) => {
			const found = now.get(token.name)?.value;
			if (found === undefined) return;
			const all = [...now].filter(([key]) => key.startsWith(layers));
			if (all[0]?.[0] !== layers + name) {
				if (made.length > 0) shown.set([layer]);
				made = [];
				return;
			}
			const component = found.component as ComponentType<Props> & { readonly [BUILT_IN]?: ComponentType<Props> };
			const BuiltIn = found.replaces === true ? component[BUILT_IN] : component;
			if (BuiltIn === undefined) return;
			const parts = [BuiltIn, ...all.map(([, { value }]) => value.component)];
			if (parts.length === made.length && parts.every((part, at) => part === made[at])) return;
			made = parts;
			const Wrapped = all.reduceRight<ComponentType<Props>>(
				(Inner, [key, { value }]) =>
					around(key.slice(layers.length), token.name, value.component as ComponentType<Around<Props>>, Inner),
				BuiltIn,
			);
			Object.assign(Wrapped, { [BUILT_IN]: BuiltIn });
			shown.set([layer, componentOf(token, Wrapped, { replaces: true })]);
		};
		self.contribute(Components, shown);
		wrap(offered.value);
		self.on(offered, (event) => {
			if (event.kind === "value") wrap(event.value);
		});
	});
}

/** `Ours` around `Inner`, which stands alone once ours threw. */
function around<Props extends object>(
	name: string,
	part: string,
	Ours: ComponentType<Around<Props>>,
	Inner: ComponentType<Props>,
): ComponentType<Props> {
	return guarded(`${name}: drawing around ${part}`, (props) => <Ours {...props} BuiltIn={Inner} />, Inner);
}

/**
 * `Part`, to be given to Pi Roam in its place: once it threw, `StandIn` shows, or nothing, and the error is reported with
 * `what` (its name, which has the plugin's in it). It is tried again when it is mounted anew. Made once, as the plugin
 * starts: made while something draws, it would be another component each time. It catches what `Part` throws as it is
 * drawn and in its effects, not in a handler or a promise, which harm nothing else.
 */
export function guarded<Props extends object>(
	what: string,
	Part: ComponentType<Props>,
	StandIn?: ComponentType<NoInfer<Props>>,
): (props: Props) => ReactNode {
	return (props) => (
		<Guard fallback={StandIn === undefined ? null : <StandIn {...props} />} what={what}>
			<Part {...props} />
		</Guard>
	);
}

/** The stand-in of what would be missed without a word, such as a page or a form. */
export function Stopped() {
	const { t } = useMessages(messages);
	return <ErrorLine text={t("stopped")} />;
}

type GuardProps = {
	readonly what: string;
	readonly fallback: ReactNode;
	/** For who has more to take back than what is inside. */
	readonly onBroken?: () => void;
	readonly children: ReactNode;
};

export class Guard extends Component<GuardProps, { readonly broken: boolean }> {
	override state = { broken: false };

	static getDerivedStateFromError() {
		return { broken: true };
	}

	override componentDidCatch(error: unknown) {
		reportError(this.props.what, error);
		this.props.onBroken?.();
	}

	override render() {
		return this.state.broken ? this.props.fallback : this.props.children;
	}
}
