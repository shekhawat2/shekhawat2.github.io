// Import pre-generated timestamps
import timestampsData from './timestamps.json';

const timestamps: Record<string, string> = timestampsData;

export function getPageTimestamp(filePath: string): string {
  // For production, use pre-generated timestamps (ISO format)
  // These will be formatted in the browser with local timezone
  return timestamps[filePath] || new Date().toISOString();
}
