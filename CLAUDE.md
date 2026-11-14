@AGENTS.md

# Claude Code 向けの補足

- 共通のルールは AGENTS.md にある。2人の AI で同じにするため、共通のことはこのファイルではなく AGENTS.md に書く
- push・PR・マージの前の問いかけには、選択肢つきの質問（AskUserQuestion）を使う
- 計画は plan mode で立て、ExitPlanMode で承認をもらう。plan mode の計画ファイル（`~/.claude/plans/`）はこのPCにしか残らないので、承認後に `docs/plan/`（AGENTS.md の「計画（plan）」）へ写す
- `.claude/settings.json` で、`git push`・`gh pr create`・`gh pr merge` は実行のたびに確認が出る。main への直接の push は禁止している
- 別の人の PC で、その人の AI にやらせる手順書（`docs/*-windows.md` など）を作るときは、skill `ai-handoff-doc`（`.claude/skills/ai-handoff-doc/`）の流れで進める
