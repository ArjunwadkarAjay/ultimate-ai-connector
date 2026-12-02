export async function extractTextFromFile(file: File): Promise<string> {
    const fileExtension = file.name.split('.').pop()?.toLowerCase();

    switch (fileExtension) {
        case 'txt':
        case 'md':
            return await extractTextFromTxt(file);
        case 'pdf':
            return await extractTextFromPdf(file);
        case 'csv':
            return await extractTextFromCsv(file);
        case 'xlsx':
        case 'xls':
            return await extractTextFromExcel(file);
        default:
            throw new Error(`Unsupported file type: ${fileExtension}`);
    }
}

async function extractTextFromTxt(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(new Error('Failed to read text file'));
        reader.readAsText(file);
    });
}

async function extractTextFromPdf(file: File): Promise<string> {
    try {
        const pdfjsLib = await import('pdfjs-dist');
        // Set the worker source
        const workerSrc = new URL(
            'pdfjs-dist/build/pdf.worker.min.mjs',
            import.meta.url
        ).toString();
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

        const typedarray = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: typedarray }).promise;

        let fullText = '';
        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
            const page = await pdf.getPage(pageNum);
            const textContent = await page.getTextContent();
            const pageText = textContent.items.map((item: any) => item.str).join(' ');
            fullText += pageText + ' ';
        }
        return fullText.trim();
    } catch (error: any) {
        throw new Error(`Failed to extract text from PDF: ${error.message}`);
    }
}

async function extractTextFromCsv(file: File): Promise<string> {
    const text = await extractTextFromTxt(file);
    const lines = text.split('\n');
    let formattedText = '';

    for (let i = 0; i < lines.length; i++) {
        if (lines[i].trim()) {
            const row = lines[i].split(',').map(cell => cell.trim());
            formattedText += `Row ${i + 1}: ${row.join(' | ')}\n`;
        }
    }
    return formattedText;
}

async function extractTextFromExcel(file: File): Promise<string> {
    try {
        const { read, utils } = await import('xlsx');
        const data = await file.arrayBuffer();
        const workbook = read(data);
        let fullText = '';

        for (const sheetName of workbook.SheetNames) {
            const worksheet = workbook.Sheets[sheetName];
            const json = utils.sheet_to_json(worksheet, { header: 1 }) as string[][];
            const sheetText = json.map(row => row.join('\t')).join('\n');
            fullText += `Sheet: ${sheetName}\n${sheetText}\n\n`;
        }
        return fullText.trim();
    } catch (error: any) {
        throw new Error(`Failed to extract text from Excel file: ${error.message}`);
    }
}
