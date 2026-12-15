#!/usr/bin/env python3
import json, os, re, sys

try:
    import rosbag2_py
except ImportError as exc:
    print(json.dumps({
        "error": f"rosbag2_py is not available ({exc}); source a ROS 2 environment first.",
        "code": "ROS_NOT_INSTALLED",
    }), file=sys.stderr)
    sys.exit(2)


def infer_storage_id(bag, requested):
    if requested:
        return requested
    metadata = os.path.join(bag, "metadata.yaml")
    try:
        with open(metadata, "r", encoding="utf-8") as handle:
            match = re.search(r"^\s*storage_identifier:\s*(\S+)\s*$", handle.read(), re.M)
            if match:
                return match.group(1)
    except OSError:
        pass
    return "sqlite3"


def apply_filter(reader, wanted, start_ns, end_ns):
    try:
        storage_filter = rosbag2_py.StorageFilter()
    except AttributeError:
        return
    if wanted:
        storage_filter.topics = [wanted]
    if start_ns is not None:
        try:
            storage_filter.start_time = int(start_ns)
        except AttributeError:
            pass
    if end_ns is not None:
        try:
            storage_filter.end_time = int(end_ns)
        except AttributeError:
            pass
    try:
        reader.set_filter(storage_filter)
    except AttributeError:
        pass


def main():
    request = json.load(sys.stdin)
    bag = request["bagPath"]
    storage = infer_storage_id(bag, request.get("storageId", ""))
    start_ns = request.get("startNs")
    end_ns = request.get("endNs")
    reader = rosbag2_py.SequentialReader()
    reader.open(rosbag2_py.StorageOptions(uri=bag, storage_id=storage), rosbag2_py.ConverterOptions("", ""))
    wanted = request.get("topic")
    apply_filter(reader, wanted, start_ns, end_ns)
    limit = max(1, min(int(request.get("limit", 100)), 1000))
    rows, gaps = [], []
    previous = None
    while reader.has_next() and len(rows) < limit:
        topic, data, timestamp = reader.read_next()
        if end_ns is not None and timestamp > int(end_ns):
            break
        if wanted and topic != wanted:
            continue
        if start_ns is not None and timestamp < int(start_ns):
            continue
        if previous is not None and timestamp - previous > int(request.get("gapNanoseconds", 1_000_000_000)):
            gaps.append({"from": previous, "to": timestamp, "durationNanoseconds": timestamp - previous})
        previous = timestamp
        rows.append({"topic": topic, "timestampNanoseconds": timestamp, "serializedBytes": len(data)})
    print(json.dumps({"topic": wanted, "samples": rows, "gaps": gaps, "count": len(rows)}))


if __name__ == "__main__":
    main()
