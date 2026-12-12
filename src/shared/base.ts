import { Notice, Plugin, TFile, normalizePath, requestUrl } from "obsidian";
import { XView, type ViewOptions } from "./view";
import type { Tweet } from "./core";

export class NeedLogin extends Error {}

export abstract class XPlugin<S extends { folder: string }> extends Plugin {
  abstract settings: S;
  abstract viewOptions: ViewOptions;
  busy = false;

  registerXView(build: (v: XView) => void) {
    this.registerView(this.viewOptions.type, (leaf) => new XView(leaf, this.viewOptions, build));
    this.addRibbonIcon(this.viewOptions.icon, this.viewOptions.title, () => void this.openView());
  }
  async saveSettings() { await this.saveData(this.settings); }
  async openView(): Promise<XView> {
    const ws = this.app.workspace;
    let leaf = ws.getLeavesOfType(this.viewOptions.type)[0];
    if (!leaf) { leaf = ws.getLeaf("tab"); await leaf.setViewState({ type: this.viewOptions.type, active: true }); }
    await leaf.loadIfDeferred();
    await ws.revealLeaf(leaf);
    return leaf.view as XView;
  }
  async run(job: (v: XView) => Promise<void>) {
    if (this.busy) { new Notice("Already running."); return; }
    this.busy = true;
    const v = await this.openView();
    v.stopRequested = false;
    try { await job(v); } catch (e) {
      const msg = (e as Error).message;
      if (e instanceof NeedLogin) await v.login();
      else console.error(this.manifest.id, e);
      v.setStatus(msg);
      new Notice(msg, 8000);
    } finally { this.busy = false; }
  }
  async ensureFolder(path: string) {
    let cur = "";
    for (const part of normalizePath(path).split("/")) { cur = cur ? `${cur}/${part}` : part; if (!this.app.vault.getAbstractFileByPath(cur)) await this.app.vault.createFolder(cur); }
  }
  async writeNote(name: string, body: string): Promise<TFile> {
    await this.ensureFolder(this.settings.folder);
    const path = normalizePath(`${this.settings.folder}/${name.replace(/[\\/:*?"<>|#^[\]]/g, " ").trim()}.md`);
    const f = this.app.vault.getAbstractFileByPath(path);
    if (f instanceof TFile) { await this.app.vault.modify(f, body); return f; }
    return this.app.vault.create(path, body);
  }
  async writeImage(name: string, data: ArrayBuffer): Promise<string> {
    const dir = `${this.settings.folder}/images`;
    await this.ensureFolder(dir);
    const path = normalizePath(`${dir}/${name}`);
    const f = this.app.vault.getAbstractFileByPath(path);
    if (f instanceof TFile) await this.app.vault.modifyBinary(f, data);
    else await this.app.vault.createBinary(path, data);
    return path;
  }
}

// Free public endpoint, no key: exact counters and the author's follower count for one post.
export async function fetchPost(id: string): Promise<Partial<Tweet> | null> {
  try {
    const r = await requestUrl({ url: `https://api.fxtwitter.com/i/status/${id}`, throw: false });
    const p = r.status === 200 ? r.json?.tweet : null;
    return p ? { views: p.views ?? 0, likes: p.likes ?? 0, followers: p.author?.followers ?? 0, text: p.text ?? "" } : null;
  } catch { return null; }
}
