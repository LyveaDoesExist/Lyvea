import { Redis } from "@upstash/redis";
import { promises as fs } from "fs";
import path from "path";
import type { Game } from "./game/types";

/**
 * Game state is stored as one JSON document per room, with a version number
 * for optimistic concurrency (compare-and-set), so two players acting at the
 * same moment can never overwrite each other.
 *
 * - Production (Vercel): Upstash Redis — set UPSTASH_REDIS_REST_URL/TOKEN
 *   (or KV_REST_API_URL/TOKEN, which the Vercel marketplace integration adds).
 * - Local dev: JSON files in ./.data
 */
export interface Stored {
  game: Game;
  version: number;
}

interface Store {
  get(code: string): Promise<Stored | null>;
  /** returns false if someone else wrote first */
  put(code: string, game: Game, expectedVersion: number): Promise<boolean>;
}

const TTL_SECONDS = 60 * 60 * 24 * 90; // rooms expire after 90 days idle

class RedisStore implements Store {
  constructor(private r: Redis) {}
  async get(code: string): Promise<Stored | null> {
    const [game, version] = await Promise.all([
      this.r.get<Game>(`gw:${code}`),
      this.r.get<number>(`gw:${code}:v`),
    ]);
    if (!game) return null;
    return { game, version: Number(version ?? 0) };
  }
  async put(code: string, game: Game, expectedVersion: number): Promise<boolean> {
    const script = `
      local cur = redis.call('GET', KEYS[2])
      if (cur == false and ARGV[1] == '0') or cur == ARGV[1] then
        redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[4])
        redis.call('SET', KEYS[2], ARGV[3], 'EX', ARGV[4])
        return 1
      end
      return 0`;
    const res = await this.r.eval(
      script,
      [`gw:${code}`, `gw:${code}:v`],
      [String(expectedVersion), JSON.stringify(game), String(expectedVersion + 1), String(TTL_SECONDS)],
    );
    return Number(res) === 1;
  }
}

class FileStore implements Store {
  private dir = path.join(process.cwd(), ".data");
  private lock: Promise<unknown> = Promise.resolve();
  private file(code: string) {
    return path.join(this.dir, `${code.replace(/[^A-Z0-9]/g, "")}.json`);
  }
  async get(code: string): Promise<Stored | null> {
    try {
      return JSON.parse(await fs.readFile(this.file(code), "utf8")) as Stored;
    } catch {
      return null;
    }
  }
  async put(code: string, game: Game, expectedVersion: number): Promise<boolean> {
    const run = async () => {
      const cur = await this.get(code);
      if ((cur?.version ?? 0) !== expectedVersion) return false;
      await fs.mkdir(this.dir, { recursive: true });
      const tmp = this.file(code) + ".tmp";
      await fs.writeFile(tmp, JSON.stringify({ game, version: expectedVersion + 1 }));
      await fs.rename(tmp, this.file(code));
      return true;
    };
    const p = this.lock.then(run, run);
    this.lock = p.catch(() => undefined);
    return p;
  }
}

let store: Store | null = null;

export function getStore(): Store {
  if (store) return store;
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (url && token) store = new RedisStore(new Redis({ url, token }));
  else {
    if (process.env.VERCEL) {
      console.warn("[grail-war] No Redis configured — data will NOT persist on Vercel. Add Upstash Redis.");
    }
    store = new FileStore();
  }
  return store;
}

export function storageKind(): "redis" | "file" {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  return url ? "redis" : "file";
}
