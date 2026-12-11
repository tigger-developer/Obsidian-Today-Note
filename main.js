// ABOUTME: Provides the Obsidian command, ribbon icon, and note configuration.
// ABOUTME: Uses the host file picker and public vault APIs to open configured notes.

const {
	FuzzySuggestModal,
	Notice,
	Plugin,
	PluginSettingTab,
	Setting,
	TFile,
	setIcon,
} = require("obsidian");

const DEFAULT_SETTINGS = {
	targetPath: "",
	shortcuts: [],
};

class DailyNoteKeyPlugin extends Plugin {
	settings = { ...DEFAULT_SETTINGS };
	pendingSave = Promise.resolve();

	async onload() {
		await this.loadSettings();

		const openToday = () => this.openNote(this.settings.targetPath, "Today note");
		this.addCommand({ id: "open-today-note", name: "Open today note", callback: openToday });
		for (const entry of this.settings.shortcuts) this.registerShortcut(entry);
		this.ribbonIconEl = this.addRibbonIcon("calendar", "Open today note", openToday);
		this.updateRibbonStatus();
		this.registerEvent(this.app.vault.on("create", () => this.updateRibbonStatus()));
		this.registerEvent(this.app.vault.on("delete", () => this.updateRibbonStatus()));
		this.registerEvent(this.app.vault.on("rename", () => this.updateRibbonStatus()));

		this.settingsTab = new DailyNoteKeySettingTab(this.app, this);
		this.addSettingTab(this.settingsTab);
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	registerShortcut(entry) {
		this.addCommand({
			id: "note-" + entry.id,
			name: "Open " + entry.path,
			callback: () => this.openNote(entry.path, entry.path),
		});
	}

	editSettings(propose) {
		this.pendingSave = this.pendingSave.then(async () => {
			if (this.unloaded) return;
			const previous = this.settings;
			const next = propose(previous);
			if (!next) return;
			await this.saveData(next);
			this.settings = next;
			if (this.unloaded) return;
			// Immutable edits preserve the objects for every unaffected command.
			const retained = new Set(next.shortcuts);
			const existing = new Set(previous.shortcuts);
			for (const entry of previous.shortcuts) {
				if (!retained.has(entry)) this.removeCommand("note-" + entry.id);
			}
			for (const entry of next.shortcuts) {
				if (!existing.has(entry)) this.registerShortcut(entry);
			}
			this.updateRibbonStatus();
			this.settingsTab.display();
		}).catch((error) => {
			console.error("Daily Note Key: settings update failed", error);
			new Notice("Could not update note shortcuts.");
		});
		return this.pendingSave;
	}

	onunload() {
		this.unloaded = true;
	}

	selectShortcut(id, path) {
		return this.editSettings((settings) => {
			const entries = settings.shortcuts;
			if (entries.some((entry) => entry.id !== id && entry.path === path)) {
				new Notice("Already configured: " + path);
				return;
			}
			if (id === null) {
				const entry = { id: crypto.getRandomValues(new Uint32Array(4)).join("-"), path };
				return { ...settings, shortcuts: [...entries, entry] };
			}
			return { ...settings, shortcuts: entries.map((entry) =>
				entry.id === id ? { id, path } : entry) };
		});
	}

	getConfiguredFile(path = this.settings.targetPath) {
		const file = this.app.vault.getAbstractFileByPath(path);
		return file instanceof TFile ? file : null;
	}

	updateRibbonStatus() {
		const targetFile = this.getConfiguredFile();
		if (targetFile) {
			setIcon(this.ribbonIconEl, "calendar");
			this.ribbonIconEl.classList.remove("daily-note-key-missing");
			this.ribbonIconEl.setAttribute("aria-label", "Open today note");
			return;
		}

		setIcon(this.ribbonIconEl, "alert-triangle");
		this.ribbonIconEl.classList.add("daily-note-key-missing");
		this.ribbonIconEl.setAttribute(
			"aria-label",
			"Today note is unavailable; configure a note",
		);
	}

	async openNote(path, label) {
		try {
			const file = this.getConfiguredFile(path);
			if (!file) {
				new Notice(label + " is not configured or is unavailable.");
				return;
			}
			await this.app.workspace.getLeaf(false).openFile(file);
		} catch {
			new Notice("Could not open " + label + ".");
		}
	}
}

class NoteSuggestModal extends FuzzySuggestModal {
	constructor(app, onChoose) {
		super(app);
		this.onChoose = onChoose;
	}

	getItems() {
		return this.app.vault
			.getMarkdownFiles()
			.sort((first, second) => first.path.localeCompare(second.path));
	}

	getItemText(file) {
		return file.path;
	}

	onChooseItem(file) {
		void this.onChoose(file).catch(() => {
			new Notice("Could not save note selection.");
		});
	}
}

class DailyNoteKeySettingTab extends PluginSettingTab {
	constructor(app, plugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display() {
		const { containerEl } = this;
		containerEl.empty();
		const backButton = containerEl.createEl("button", { text: "Back" });
		backButton.setAttribute("type", "button");
		backButton.setAttribute("aria-label", "Back to Obsidian settings");
		backButton.addEventListener("click", () => this.app.setting.close());

		new Setting(containerEl)
			.setName("Today note path")
			.setDesc(this.plugin.settings.targetPath || "No note selected")
			.addButton((button) => {
				button.setButtonText("Choose note").onClick(() => {
					this.pickNote((path) => this.setToday(path));
				});
			})
			.addExtraButton((button) => {
				button
					.setIcon("reset")
					.setTooltip("Clear selected note")
					.onClick(() => this.setToday(""));
			});
		new Setting(containerEl)
			.setName("Additional note shortcuts")
			.setDesc("Assign keys in Obsidian Settings → Hotkeys.")
			.addButton((button) => button.setButtonText("Add note").onClick(() =>
				this.pickNote((path) => this.plugin.selectShortcut(null, path))));

		for (const { id, path } of this.plugin.settings.shortcuts) {
			new Setting(containerEl).setName(path)
				.addButton((button) => button.setButtonText("Change note")
					.setTooltip("Change note for " + path).onClick(() =>
						this.pickNote((replacement) => this.plugin.selectShortcut(id, replacement))))
				.addButton((button) => button.setButtonText("Remove")
					.setTooltip("Remove shortcut for " + path).onClick(() =>
						this.plugin.editSettings((settings) => ({
							...settings, shortcuts: settings.shortcuts.filter((entry) => entry.id !== id),
						}))));
		}
	}

	setToday(targetPath) {
		return this.plugin.editSettings((settings) => ({ ...settings, targetPath }));
	}

	pickNote(onSelect) {
		new NoteSuggestModal(this.app, (file) => onSelect(file.path)).open();
	}
}

module.exports = DailyNoteKeyPlugin;
