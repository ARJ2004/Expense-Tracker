import { Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AccountsService } from '../accounts';
import { capturedToIngest, hintKey, type CapturedTxn } from './domain/captured-txn';
import { CapturedTxnDto } from './dto/ingest-batch.dto';
import { IngestService, type BatchItem, type BatchResult } from './ingest.service';

export interface CaptureResult extends BatchResult {
  /** Rows refused one by one (invalid, or dated more than a day ahead); the rest of the batch still goes in. */
  rejected: number;
}

/**
 * Rows the phone captured (bank SMS and email now, notifications in v0.3): resolves each row's account from
 * its bank and last digits (creating "HDFC Bank ••1234" the first time), then hands the batch to
 * IngestService.ingestBatch, so idempotency, dedup against statements and categorization are the
 * same as every other source.
 */
@Injectable()
export class CaptureService {
  constructor(
    private readonly ingest: IngestService,
    private readonly accounts: AccountsService,
  ) {}

  /**
   * A row that fails validation, or is dated more than a day ahead (a phone clock far off), is
   * counted as rejected instead of failing the batch: one bad message must never stop the phone's
   * sync from moving past it. A row carrying any field the DTO doesn't name (a message body) is
   * refused too.
   */
  async ingestCaptured(userId: string, rows: readonly object[]): Promise<CaptureResult> {
    const now = new Date();
    const items: BatchItem[] = [];
    let rejected = 0;
    for (const row of rows) {
      const c = validRow(row);
      if (!c) {
        rejected++;
        continue;
      }
      try {
        items.push(capturedToIngest(c, now));
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        rejected++;
      }
    }
    if (items.length === 0) return { created: 0, merged: 0, skipped: 0, rejected };

    const accountIds = new Map<string, string | null>();
    for (const item of items) {
      const hint = item.txn.accountHint;
      if (!hint) continue;
      const key = hintKey(hint);
      if (!accountIds.has(key)) accountIds.set(key, (await this.accounts.resolve(userId, hint))?.id ?? null);
      const accountId = accountIds.get(key);
      if (accountId) item.txn.accountId = accountId;
    }
    return { ...(await this.ingest.ingestBatch(userId, items)), rejected };
  }
}

/** The row as CapturedTxnDto validates it, or null when any field is missing, malformed or extra. */
function validRow(row: object): CapturedTxn | null {
  const dto = plainToInstance(CapturedTxnDto, row);
  return validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }).length === 0 ? dto : null;
}
