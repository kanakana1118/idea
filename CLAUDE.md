@AGENTS.md

# Claude Code 向けの補足

- 共通のルールは AGENTS.md にある。2人の AI で同じにするため、共通のことはこのファイルではなく AGENTS.md に書く
- push・PR・マージの前の問いかけには、選択肢つきの質問（AskUserQuestion）を使う
- `.claude/settings.json` で、`git push`・`gh pr create`・`gh pr merge` は実行のたびに確認が出る。main への直接の push は禁止している
