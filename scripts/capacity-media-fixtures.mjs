import { chmodSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";

export function installCapacityMediaFixtures({
  apiContainer,
  image,
  imageCount,
  run,
  runId,
}) {
  const directory = `/tmp/bespotted-capacity-images-${runId}`;
  mkdirSync(directory, { mode: 0o700 });
  try {
    run("docker", [
      "run",
      "--rm",
      "--user",
      `${process.getuid()}:${process.getgid()}`,
      "-v",
      `${directory}:/out`,
      "--entrypoint",
      "ffmpeg",
      image,
      "-hide_banner",
      "-loglevel",
      "error",
      "-nostdin",
      "-f",
      "lavfi",
      "-i",
      `testsrc2=size=1536x1152:rate=1:duration=${imageCount}`,
      "-vf",
      "noise=alls=16:allf=t+u",
      "-frames:v",
      String(imageCount),
      "-q:v",
      "3",
      "-start_number",
      "1",
      "/out/seed-%03d.jpg",
    ]);
    const files = readdirSync(directory).sort();
    if (files.length !== imageCount) {
      throw new Error(`Generated ${files.length}/${imageCount} capacity images`);
    }
    let totalBytes = 0;
    for (const file of files) {
      const absolute = path.join(directory, file);
      chmodSync(absolute, 0o644);
      totalBytes += statSync(absolute).size;
    }
    run("docker", [
      "exec",
      apiContainer,
      "mkdir",
      "-p",
      "/app/uploads/capacity/images",
    ]);
    run("docker", [
      "cp",
      `${directory}/.`,
      `${apiContainer}:/app/uploads/capacity/images`,
    ]);
    return {
      count: files.length,
      totalBytes,
      averageBytes: Math.round(totalBytes / files.length),
    };
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
}
