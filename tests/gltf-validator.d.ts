// The validator ships no types. This is the part the tests use.
declare module 'gltf-validator' {
  export function validateBytes(bytes: Uint8Array): Promise<{
    issues: {
      numErrors: number;
      messages: { severity: number; code: string; message: string; pointer?: string }[];
    };
  }>;
}
