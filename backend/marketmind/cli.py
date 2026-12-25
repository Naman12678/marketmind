import sys

from .app import build_pipeline


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit('usage: python -m marketmind.cli "TCS"')
    query = " ".join(sys.argv[1:])
    pipeline, store = build_pipeline()
    run_id = store.create(query)
    print(f"run {run_id}: researching '{query}' ...", file=sys.stderr)
    pipeline.run(run_id, query)
    run = store.get(run_id)
    if run["status"] == "failed":
        sys.exit(f"failed: {run['error']}")
    print(run["result"]["report_markdown"])


if __name__ == "__main__":
    main()
