import { Injectable } from '@nestjs/common';
import * as PDFDocument from 'pdfkit';
import { ReportDataPayload } from './interfaces/report-data.interface';

@Injectable()
export class ReportsPdfService {
  /**
   * Generates a formatted PDF report buffer containing:
   * 1. Task Statistics
   * 2. Member-Wise Productivity
   * 3. Brief Productivity Summary
   */
  async generatePdfBuffer(report: ReportDataPayload): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 40,
        info: {
          Title: `${report.workspace.name} - ${report.period.type} Report (${report.period.label})`,
          Author: 'KanbanSync Analytics',
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err) => reject(err));

      try {
        this.renderDocument(doc, report);
        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }

  private renderDocument(doc: PDFKit.PDFDocument, report: ReportDataPayload): void {
    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const left = doc.page.margins.left;

    // Header Banner
    doc
      .rect(left, 36, pageWidth, 74)
      .fillColor('#4338ca')
      .fill();

    doc
      .fillColor('#c7d2fe')
      .fontSize(9)
      .font('Helvetica-Bold')
      .text('KANBANSYNC ANALYTICS REPORT', left + 18, 48);

    doc
      .fillColor('#ffffff')
      .fontSize(18)
      .font('Helvetica-Bold')
      .text(`${report.workspace.name} — ${report.period.type} Report`, left + 18, 63, {
        width: pageWidth - 36,
      });

    doc
      .fillColor('#e0e7ff')
      .fontSize(9)
      .font('Helvetica')
      .text(
        `Period: ${report.period.label} (${report.period.timeZone})  |  Generated: ${new Date(report.generatedAt).toUTCString()}`,
        left + 18,
        88,
        { width: pageWidth - 36 },
      );

    doc.y = 128;

    // 1. Task Statistics Section
    this.renderSectionHeading(doc, 'Task Statistics', left, pageWidth);

    const stats = report.taskStatistics;
    const prod = report.productivityAnalytics;
    const totalTasks = Number(stats?.totalTasks) || 0;
    const completedTasks = Number(stats?.completedTasks) || 0;
    const pendingTasks = Number(stats?.pendingTasks) || 0;
    const inProgressTasks = Number(stats?.inProgressTasks) || 0;
    const rawPct = prod?.completionPercentage;
    const completionPct =
      totalTasks > 0
        ? Number.isFinite(rawPct)
          ? Math.min(100, Math.max(0, rawPct))
          : Math.round((completedTasks / totalTasks) * 100)
        : 0;

    const kpis = [
      { label: 'Total Tasks', value: String(totalTasks), accent: '#0f172a' },
      { label: 'Completed Tasks', value: String(completedTasks), accent: '#059669' },
      { label: 'Pending Tasks', value: String(pendingTasks), accent: '#d97706' },
      { label: 'In Progress Tasks', value: String(inProgressTasks), accent: '#2563eb' },
      { label: 'Completion %', value: `${completionPct}%`, accent: '#4338ca' },
    ];

    const gap = 8;
    const cardWidth = (pageWidth - gap * (kpis.length - 1)) / kpis.length;
    const cardHeight = 48;
    const startY = doc.y;

    kpis.forEach((kpi, idx) => {
      const x = left + idx * (cardWidth + gap);
      doc
        .roundedRect(x, startY, cardWidth, cardHeight, 6)
        .fillAndStroke('#f8fafc', '#cbd5e1');

      doc
        .fillColor('#64748b')
        .fontSize(7)
        .font('Helvetica-Bold')
        .text(kpi.label.toUpperCase(), x + 8, startY + 9, { width: cardWidth - 16 });

      doc
        .fillColor(kpi.accent)
        .fontSize(15)
        .font('Helvetica-Bold')
        .text(kpi.value, x + 8, startY + 23, { width: cardWidth - 16 });
    });

    doc.y = startY + cardHeight + 12;

    // Completion Progress Bar
    const barY = doc.y;
    const barHeight = 10;
    doc.roundedRect(left, barY, pageWidth, barHeight, 5).fill('#e2e8f0');
    if (completionPct > 0) {
      const fillWidth = Math.max(6, (completionPct / 100) * pageWidth);
      doc.roundedRect(left, barY, fillWidth, barHeight, 5).fill('#10b981');
    }

    doc
      .fillColor('#475569')
      .fontSize(8)
      .font('Helvetica')
      .text(
        `Completion Progress: ${completionPct}% (${completedTasks} completed of ${totalTasks} period tasks)`,
        left,
        barY + 14,
      );

    doc.y = barY + 34;

    // 2. Member-Wise Productivity Section
    this.ensureSpace(doc, 100);
    this.renderSectionHeading(doc, 'Member-Wise Productivity (Selected Period)', left, pageWidth);

    const colWidths = [155, 76, 70, 68, 72, 74];
    const headers = [
      'Member Name',
      'Total Assigned',
      'Completed',
      'Pending',
      'In Progress',
      'Completion %',
    ];
    this.renderTableHeader(doc, left, headers, colWidths);

    const members = stats?.memberTaskCounts ?? [];

    if (members.length === 0) {
      doc
        .fillColor('#64748b')
        .fontSize(9.5)
        .font('Helvetica')
        .text('No workspace members found.', left, doc.y + 8);
      doc.y += 28;
    } else {
      for (const member of members) {
        this.ensureSpace(doc, 28, () => {
          this.renderTableHeader(doc, left, headers, colWidths);
        });

        const assigned = Number(member.assignedCount) || 0;
        const completed = Number(member.completedCount) || 0;
        const pending = Number(member.pendingCount) || 0;
        const inProgress = Number(member.inProgressCount) || 0;
        const memberPct =
          assigned > 0
            ? Number.isFinite(member.completionRate)
              ? member.completionRate
              : Math.round((completed / assigned) * 100)
            : 0;

        const rowY = doc.y;
        const cells = [
          member.name || 'Unknown Member',
          String(assigned),
          String(completed),
          String(pending),
          String(inProgress),
          `${memberPct}%`,
        ];

        let cellX = left;
        cells.forEach((text, i) => {
          const color =
            i === 2
              ? '#059669'
              : i === 3
                ? '#d97706'
                : i === 4
                  ? '#2563eb'
                  : i === 5
                    ? '#4338ca'
                    : '#0f172a';

          doc
            .fillColor(color)
            .fontSize(9)
            .font(i === 0 || i === 5 ? 'Helvetica-Bold' : 'Helvetica')
            .text(text, cellX + 5, rowY + 6, {
              width: colWidths[i] - 10,
              align: i === 0 ? 'left' : 'center',
              ellipsis: true,
            });
          cellX += colWidths[i];
        });

        doc
          .moveTo(left, rowY + 23)
          .lineTo(left + colWidths.reduce((a, b) => a + b, 0), rowY + 23)
          .strokeColor('#e2e8f0')
          .lineWidth(0.5)
          .stroke();

        doc.y = rowY + 24;
      }
      doc.y += 14;
    }

    // 3. Brief Productivity Summary Section
    this.ensureSpace(doc, 95);
    this.renderSectionHeading(doc, 'Brief Productivity Summary', left, pageWidth);

    const summaryCards = [
      { label: 'Tasks Created', value: String(Number(prod?.createdInPeriod ?? stats?.newlyCreatedTasks) || 0), accent: '#4338ca' },
      { label: 'Tasks Completed', value: String(Number(prod?.completedInPeriod ?? completedTasks) || 0), accent: '#059669' },
      { label: 'Completed On Time', value: String(Number(prod?.completedOnTimeTasks) || 0), accent: '#0d9488' },
      { label: 'Completed Late', value: String(Number(prod?.completedLateTasks) || 0), accent: '#d97706' },
      { label: 'Overdue Tasks', value: String(Number(stats?.overdueTasks) || 0), accent: '#e11d48' },
    ];

    const sCardWidth = (pageWidth - gap * (summaryCards.length - 1)) / summaryCards.length;
    const sStartY = doc.y;

    summaryCards.forEach((card, idx) => {
      const x = left + idx * (sCardWidth + gap);
      doc
        .roundedRect(x, sStartY, sCardWidth, cardHeight, 6)
        .fillAndStroke('#f8fafc', '#cbd5e1');

      doc
        .fillColor('#64748b')
        .fontSize(7)
        .font('Helvetica-Bold')
        .text(card.label.toUpperCase(), x + 8, sStartY + 9, { width: sCardWidth - 16 });

      doc
        .fillColor(card.accent)
        .fontSize(15)
        .font('Helvetica-Bold')
        .text(card.value, x + 8, sStartY + 23, { width: sCardWidth - 16 });
    });

    doc.y = sStartY + cardHeight + 8;
  }

  private renderSectionHeading(
    doc: PDFKit.PDFDocument,
    title: string,
    left: number,
    width: number,
  ): void {
    doc
      .fillColor('#1e293b')
      .fontSize(11)
      .font('Helvetica-Bold')
      .text(title.toUpperCase(), left, doc.y);

    doc
      .moveTo(left, doc.y + 3)
      .lineTo(left + width, doc.y + 3)
      .strokeColor('#cbd5e1')
      .lineWidth(1)
      .stroke();

    doc.y += 12;
  }

  private renderTableHeader(
    doc: PDFKit.PDFDocument,
    left: number,
    headers: string[],
    colWidths: number[],
  ): void {
    const headerY = doc.y;
    const totalWidth = colWidths.reduce((a, b) => a + b, 0);
    doc.rect(left, headerY, totalWidth, 24).fill('#f1f5f9');

    let x = left;
    headers.forEach((h, i) => {
      doc
        .fillColor('#475569')
        .fontSize(8)
        .font('Helvetica-Bold')
        .text(h.toUpperCase(), x + 5, headerY + 8, {
          width: colWidths[i] - 10,
          align: i === 0 ? 'left' : 'center',
        });
      x += colWidths[i];
    });
    doc.y = headerY + 25;
  }

  private ensureSpace(
    doc: PDFKit.PDFDocument,
    neededHeight: number,
    onNewPage?: () => void,
  ): void {
    const bottomLimit = doc.page.height - doc.page.margins.bottom;
    if (doc.y + neededHeight > bottomLimit) {
      doc.addPage();
      if (onNewPage) onNewPage();
    }
  }
}
