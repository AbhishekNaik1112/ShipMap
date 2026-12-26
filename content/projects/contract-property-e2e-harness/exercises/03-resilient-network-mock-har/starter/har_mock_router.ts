export interface HarHeader {
  name: string;
  value: string;
}

export interface HarEntry {
  request: {
    method: string;
    url: string;
    postData?: { text?: string };
  };
  response: {
    status: number;
    headers: HarHeader[];
    content: {
      mimeType: string;
      text: string;
    };
  };
}

export interface HarArchive {
  log: {
    entries: HarEntry[];
  };
}

export interface MockRequest {
  method: string;
  url: string;
  body?: string;
}

export interface MockResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
  matchedIndex: number;
}

export interface HarRouterOptions {
  strictQueryOrder?: boolean;
  onExhausted?: "fail" | "repeat-last";
}

export class HarMockRouter {
  constructor(archive: HarArchive, options?: HarRouterOptions) {
    void archive;
    void options;
    throw new Error("Implement HarMockRouter constructor");
  }

  matchAndReplay(req: MockRequest): MockResponse {
    void req;
    throw new Error("Implement matchAndReplay");
  }

  getUnconsumedCount(): number {
    throw new Error("Implement getUnconsumedCount");
  }

  reset(): void {
    throw new Error("Implement reset");
  }
}
