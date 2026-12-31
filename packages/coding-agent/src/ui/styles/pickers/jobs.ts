/**
 * The jobs sheet in the terminal (`term.role = "omp.jobs.sheet"`): a box
 * titled with the running count, holding the job tree (`>` marks the selected
 * job), then the selected job's caption or command, its facts on one line, its
 * widget and the tail of the output it shows, then the keys. The box covers
 * the chat it opens over; content past the screen's height is cut above the keys.
 */
import { type Block, defineRolePainter } from "@oh-my-pi/pi-tui/term/paint";
import { replaceTabs, truncate, wrap } from "@oh-my-pi/pi-tui/text/width";
import type { Theme } from "@oh-my-pi/pi-tui/theme/contract";
import { jobTreeGuide, type JobTreePlace } from "../../../modes/view-model/overlays/job-tree";
import type { JobWidgetView } from "../../../tools/details/job-widget";
import { jobWidgetRows } from "../tools/jobs/widget";
import { bindingGlyph, boxRows, selectNavGlyphs, termOf } from "../panels/common";

/** A job or subagent heading in the job tree. */
export type JobsTermRow = {
	readonly place: JobTreePlace;
	readonly label: string;
} & (
	| { readonly kind: "agent" }
	| { readonly kind: "job"; readonly status: string; readonly type: string; readonly age: string }
);

/** The selected job's facts. */
export interface JobsTermDetail {
	/** A task's caption (shown instead of a command). */
	readonly caption?: string;
	readonly command?: string;
	/** `cwd … · pid … · exit … · local://….log`. */
	readonly facts: string;
	readonly widget?: JobWidgetView;
	/** The shown output's text. */
	readonly output?: string;
}

/** The sheet's term facts. */
export type JobsSheetTerm = {
	readonly role: "omp.jobs.sheet";
	readonly running: number;
	readonly rows: readonly JobsTermRow[];
	/** Index of the selected job, not counting headings (-1: none). */
	readonly selected: number;
	/** Whether the selected job can be cancelled from the sheet. */
	readonly cancellable: boolean;
	/** The screen's height; the whole sheet is drawn without it. */
	readonly screenRows?: number;
	readonly detail?: JobsTermDetail;
};

/** Command lines shown before the count of the rest. */
const COMMAND_LINES = 12;
/** Output lines shown from its end. */
const OUTPUT_TAIL_LINES = 8;
/** Detail rows are indented under the list. */
const DETAIL_INDENT = "   ";
/** The widget never draws wider. */
const WIDGET_MAX_WIDTH = 80;
/** Cells the box takes from each row. */
const BOX_COLUMNS = 4;
/** Rows around the content: both borders, a blank row and the keys. */
const BOX_ROWS = 4;

defineRolePainter("col", "omp.jobs.sheet", (node, cx): Block => {
	const term = termOf<JobsSheetTerm>(node);
	const theme = cx.theme;
	const room = Math.max(0, (term.screenRows ?? Number.POSITIVE_INFINITY) - BOX_ROWS);
	const content = contentRows(term, theme, Math.max(1, cx.width - BOX_COLUMNS)).slice(0, room);
	content.push("", theme.fg("dim", keyHints(term, theme)));
	return { rows: boxRows(theme, `Background jobs · ${term.running ?? 0} running`, content, cx.width) };
});

/** The keys the sheet takes, by what they do now. */
function keyHints(term: Partial<JobsSheetTerm>, theme: Theme): string {
	const hints: string[] = [];
	const jobs = (term.rows ?? []).filter(entry => entry.kind === "job");
	if (jobs.length > 1) hints.push(`${selectNavGlyphs(theme)} select`);
	if (term.cancellable) hints.push("x cancel job");
	hints.push(`${bindingGlyph("tui.select.cancel", "escape", theme)} close`);
	return hints.join(" · ");
}

/** The job tree and the selected job's detail, at most `width` cells wide. */
function contentRows(term: Partial<JobsSheetTerm>, theme: Theme, width: number): string[] {
	const entries = term.rows ?? [];
	if (entries.length === 0) return ["No background jobs"];
	const rows: string[] = [];
	let jobIndex = 0;
	for (const entry of entries) {
		const guide = jobTreeGuide(entry.place, theme.symbols);
		if (entry.kind === "agent") {
			rows.push(truncate(`  ${guide}${entry.label}`, width));
			continue;
		}
		const marker = jobIndex++ === term.selected ? "> " : "  ";
		rows.push(truncate(`${marker}${guide}${entry.status}  ${entry.type} ${entry.age}  ${entry.label}`, width));
	}
	const detail = term.detail;
	if (!detail) return rows;
	const inner = Math.max(1, width - DETAIL_INDENT.length);
	const indent = (line: string): string => truncate(`${DETAIL_INDENT}${line}`, width);
	if (detail.caption) for (const line of wrap(detail.caption, inner)) rows.push(indent(theme.fg("muted", line)));
	else if (detail.command !== undefined) {
		const lines = replaceTabs(detail.command).split("\n");
		for (const line of lines.slice(0, COMMAND_LINES)) rows.push(indent(line));
		if (lines.length > COMMAND_LINES) rows.push(indent(`… ${lines.length - COMMAND_LINES} more command lines`));
	}
	if (detail.facts) rows.push(indent(detail.facts));
	if (detail.widget)
		for (const line of jobWidgetRows(theme, detail.widget, Math.min(inner, WIDGET_MAX_WIDTH)))
			rows.push(indent(line));
	const output = (detail.output ?? "").replace(/\n+$/, "");
	if (output) for (const line of output.split("\n").slice(-OUTPUT_TAIL_LINES)) rows.push(indent(replaceTabs(line)));
	return rows;
}
