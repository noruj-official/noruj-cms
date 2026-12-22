import Bot from "@lucide/svelte/icons/bot";
import Car from "@lucide/svelte/icons/car";
import Code2 from "@lucide/svelte/icons/code-2";
import Compass from "@lucide/svelte/icons/compass";
import Cpu from "@lucide/svelte/icons/cpu";
import FlaskConical from "@lucide/svelte/icons/flask-conical";
import Layers from "@lucide/svelte/icons/layers";
import Rocket from "@lucide/svelte/icons/rocket";
import Sparkles from "@lucide/svelte/icons/sparkles";
import Tag from "@lucide/svelte/icons/tag";
import Wrench from "@lucide/svelte/icons/wrench";
import Zap from "@lucide/svelte/icons/zap";

export const CATEGORY_ICON_MAP: Record<string, typeof Tag> = {
	sparkles: Sparkles,
	bot: Bot,
	cpu: Cpu,
	car: Car,
	zap: Zap,
	code: Code2,
	wrench: Wrench,
	tag: Tag,
	flask: FlaskConical,
	rocket: Rocket,
	compass: Compass,
	layers: Layers,
	ai: Sparkles,
	robotics: Bot,
	electronics: Cpu,
	automotive: Car,
	energy: Zap,
	software: Code2,
	engineering: Wrench,
};

export function getCategoryIcon(icon?: string, fallbackId?: string): typeof Tag {
	return (
		(icon ? CATEGORY_ICON_MAP[icon] : undefined) ??
		(fallbackId ? CATEGORY_ICON_MAP[fallbackId] : undefined) ??
		Tag
	);
}
