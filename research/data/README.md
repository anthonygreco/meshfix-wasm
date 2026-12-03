# research/data

Test data for the repair studies in `research/`. Everything here except this README and `checksums.md5` is git-ignored.

- `thingi10k/` (not present until fetched): 217 wild and 300 held-out Thingi10K models from Hugging Face (https://huggingface.co/datasets/Thingi10K/Thingi10K), plus 300 perturbed copies with 1% of faces removed. Rebuild with `research/2026-09-23-repair-batch/native/fetch-meshes.sh`, which checks every file against `checksums.md5`. Verified end to end on 2026-10-30.
- `local-models/`: what remains of the local model corpus. `~/.vaxis-backups/models` no longer exists, and these can't be downloaded. `inputs/` holds three original models, `prefill/` holds meshes saved before the hole-filling step, and `exports-new7/` holds repaired outputs from the final build for models with no matching output in `2026-09-23-repair-batch/out/`.
- `scratch-archive/`: logs, harness variants and intermediate results from the original session scratch folders that the repo didn't already have.

`native/go.sh` and `native/export-count.sh` still hard-code the old scratch paths and `~/.vaxis-backups/models`, so they won't run as they are.
