# GEMINI.md

Antigravity だけが読む補足。共通のルールは AGENTS.md にある（Antigravity は AGENTS.md も読む）。2人の AI で同じにするため、共通のことはここではなく AGENTS.md に書く。

## 計画（plan）

- 計画は Antigravity の計画（Implementation Plan）で立て、承認をもらう。Antigravity の中の計画はこのPCにしか残らないので、承認後に `docs/plan/`（AGENTS.md の「計画（plan）」）へ写す

## Windows のPCで開いたとき

- `docs/machines.md` に Windows の記録がまだ無ければ、セットアップが済んでいない。最初に `docs/setup-windows.md` を読み、その手順で、持ち主と話しながら進める
- WSL の中のフォルダは、コマンドパレットの「Remote-WSL: Open Folder in WSL」で開いていること（`\\wsl.localhost\...` のパスで開くと不具合が出ることがある）
- DB の作り直しや seed の時間の計測を頼まれたら、`docs/rebuild-db-windows.md` を読み、その手順で進める（MVP 003 がマージされるまでは始めない）
