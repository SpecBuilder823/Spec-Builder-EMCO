/* =====================================================
   GLOBAL DATA
===================================================== */

let detectedSections = [];
let products = [];

function getProjectNameFromFileName(fileName) {
    let projectName = (fileName || "")
        .replace(/\.[^.]+$/, "")
        .trim();

    const hasQuotePrefix =
        /^(?:quote|quotation)\s*[-–—:]\s*/i.test(projectName);

    projectName = projectName
        .replace(/^(?:quote|quotation)\s*[-–—:]\s*/i, "")
        .replace(/\s*[-–—:]?\s*(?:quote|quotation)\s*$/i, "")
        .replace(/_/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    if (hasQuotePrefix) {
        projectName = projectName
            .replace(/\s*[-–—]\s*\d{3,}\s*$/, "")
            .trim();
    }

    return projectName;
}

function fillProjectNameFromSelectedFile() {
    const file = document.getElementById("pdfFile")?.files?.[0];
    const projectNameInput = document.getElementById("projectName");

    if (!file || !projectNameInput) return;

    projectNameInput.value = getProjectNameFromFileName(file.name);
}

/* =====================================================
   PDF IMPORT
===================================================== */
function extractProjectNameFromFileName(fileName) {
    const fileNameWithoutExtension = fileName
        .replace(/\.[^.]+$/, "")
        .trim();

    const match = fileNameWithoutExtension.match(
        /^Quote\s*-\s*(.+?)(?:\s*-\s*\d+)?$/i
    );

    return match ? match[1].trim() : "";
}

function getEmcoCellBelowHeader(
    rows,
    headerPattern,
    nextColumnPattern,
    combineConsecutiveLines = false
) {
    const firstPageRows = rows.filter(
        row => row.page === 1 && row.text
    );

    function findLabelStart(parts, pattern, startAt = 0) {
        for (let i = startAt; i < parts.length; i++) {
            let combinedText = "";

            for (let j = i; j < Math.min(parts.length, i + 4); j++) {
                combinedText = `${combinedText} ${parts[j].text || ""}`.trim();

                if (pattern.test(combinedText)) {
                    return { index: i, part: parts[i] };
                }
            }
        }

        return null;
    }

    for (const headerRow of firstPageRows) {
        const parts = headerRow.parts || [];
        const header = findLabelStart(parts, headerPattern);

        if (!header) continue;

        const nextColumn = findLabelStart(
            parts,
            nextColumnPattern,
            header.index + 1
        );

        if (!nextColumn) continue;

        const columnStart = header.part.x - 2;
        const columnEnd = nextColumn.part.x - 2;

        if (combineConsecutiveLines) {
            const rowsWithCellText = firstPageRows
                .filter(row => row.y < headerRow.y)
                .sort((a, b) => b.y - a.y)
                .map(row => ({
                    row,
                    parts: (row.parts || [])
                        .filter(part =>
                            part.x >= columnStart &&
                            part.x < columnEnd
                        )
                        .sort((a, b) => a.x - b.x)
                }))
                .filter(item => item.parts.length > 0);

            if (!rowsWithCellText.length) return "";

            const selectedRows = [rowsWithCellText[0]];

            for (let i = 1; i < rowsWithCellText.length; i++) {
                const previousRow = selectedRows[selectedRows.length - 1];
                const currentRow = rowsWithCellText[i];
                const verticalGap = previousRow.row.y - currentRow.row.y;

                if (verticalGap > 18) break;

                selectedRows.push(currentRow);
            }

            const combinedValue = selectedRows
                .flatMap(item => item.parts.map(part => part.text))
                .join(" ");

            return normalizeQuoteText(combinedValue)
                .replace(/-\s+/g, "-");
        }

        const valueRow = firstPageRows
            .filter(row => row.y < headerRow.y)
            .sort((a, b) => b.y - a.y)[0];

        if (!valueRow) return "";

        const value = (valueRow.parts || [])
            .filter(part =>
                part.x >= columnStart &&
                part.x < columnEnd
            )
            .map(part => part.text)
            .join(" ");

        return normalizeQuoteText(value);
    }

    return "";
}

function extractQuoteCoverInfo(rows) {
    const firstPageRows = rows.filter(row => row.page === 1 && row.text);
    const allText = firstPageRows.map(row => row.text).join(" ");

   const quotationMatch = allText.match(
    /\bQuotation\s*:\s*([A-Z0-9.-]+)/i
);

const toMatch = allText.match(
    /\bTo\s*:\s*(.+?)(?=\s+Date\s*:|$)/i
);
   
    const email =
        allText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || "";

    const quoteMatch = allText.match(
        /\b(?:CUSTOMER\s+)?QUOTE(?:\s+(?:NO\.?|NUMBER))?\s*[-:#]?\s*(\d{4,})\b/i
    );
   const plumber = toMatch
    ? normalizeQuoteText(toMatch[1])
    : "";
   
    const customerRow = firstPageRows.find(row =>
        /\bCUSTOMER\s*:/i.test(row.text)
    );

    const customerMatch = customerRow?.text.match(
        /\bCUSTOMER\s*:\s*(.+?)(?=\s+DATE\s*:|$)/i
    );

   const emcoQuotationNumber = getEmcoCellBelowHeader(
    rows,
    /\bQuotation number\b/i,
    /\bQuotation date\b/i
);

const placedBy = getEmcoCellBelowHeader(
    rows,
    /\bPlaced by\b/i,
    /\bOur reference\b/i,
    true
);

const invoiceHeaderRow = firstPageRows.find(row =>
    /\bInvoice\s+address\b/i.test(row.text)
);

const deliveryHeaderRow = firstPageRows.find(row =>
    /\bDelivery\s+address\b/i.test(row.text)
);

const invoiceHeaderX = invoiceHeaderRow?.parts?.find(part =>
    /\bInvoice\b/i.test(part.text)
)?.x;

const deliveryHeaderX = deliveryHeaderRow?.parts?.find(part =>
    /\bDelivery\b/i.test(part.text)
)?.x;

const invoiceAddressValueRow =
    invoiceHeaderRow &&
    Number.isFinite(invoiceHeaderX) &&
    Number.isFinite(deliveryHeaderX)
        ? firstPageRows
            .filter(row => row.y < invoiceHeaderRow.y)
            .sort((a, b) => b.y - a.y)
            .find(row =>
                (row.parts || []).some(part =>
                    part.x >= invoiceHeaderX - 2 &&
                    part.x < deliveryHeaderX - 2 &&
                    !/\b(?:Invoice|Delivery)\s+address\b/i.test(part.text)
                )
            )
        : null;

const invoiceAddress = normalizeQuoteText(
    [...(invoiceAddressValueRow?.parts || [])]
        .filter(part =>
            part.x >= invoiceHeaderX - 2 &&
            part.x < deliveryHeaderX - 2 &&
            !/\b(?:Invoice|Delivery)\s+address\b/i.test(part.text)
        )
        .sort((a, b) => a.x - b.x)
        .map(part => part.text)
        .join(" ")
);

const emcoOrderNumber = getEmcoCellBelowHeader(
    rows,
    /\bOrder number\b/i,
    /\bOrder date\b/i
);

const yourRef1 = getEmcoCellBelowHeader(
    rows,
    /\bYour ref\s*1\b/i,
    /\bOur reference\b/i,
    true
);

const isEmcoOrderConfirmation =
    firstPageRows.some(row => /\bORDER CONFIRMATION\b/i.test(row.text)) &&
    firstPageRows.some(row => /\bOrder number\b/i.test(row.text)) &&
    firstPageRows.some(row => /\bYour ref\s*1\b/i.test(row.text));
   
const isEmcoPlacedByQuote =
    firstPageRows.some(row => /\bQuotation number\b/i.test(row.text)) &&
    firstPageRows.some(row => /\bPlaced by\b/i.test(row.text)) &&
    firstPageRows.some(row => /\bInvoice address\b/i.test(row.text));
   
    return {
    customer: isEmcoOrderConfirmation
        ? yourRef1
        : (
            isEmcoPlacedByQuote
                ? placedBy
                : (customerMatch?.[1]?.trim() || "")
        ),
    quoteNumber:
        quotationMatch?.[1] ||
        emcoOrderNumber ||
        emcoQuotationNumber ||
        quoteMatch?.[1] ||
        "",
    email,
    plumber: isEmcoPlacedByQuote ? invoiceAddress : plumber,
    isTechMechanicalQuote: Boolean(quotationMatch && toMatch),
    isEmcoPlacedByQuote,
    isEmcoOrderConfirmation
};
}

function fillQuoteCoverInputs(info) {
    const quoteNumberInput = document.getElementById("quoteNumber");

    if (quoteNumberInput) {
        quoteNumberInput.value = info.quoteNumber || "";
    }

    if (info.isTechMechanicalQuote) {
        const plumberInput =
            document.getElementById("plumbingContractor") ||
            document.getElementById("plumber");

        if (plumberInput) {
            plumberInput.value = info.plumber || "";
        }

        ["customer", "builder", "designer", "version", "preparedByEmail"]
            .forEach(id => {
                const input = document.getElementById(id);
                if (input) input.value = "";
            });

        return;
    }

    if (info.isEmcoPlacedByQuote) {
    const placedByCustomerInput =
        document.getElementById("customer");

    const plumberInput =
        document.getElementById("plumbingContractor") ||
        document.getElementById("plumber");

    const emcoEmailInput =
        document.getElementById("preparedByEmail");

    if (placedByCustomerInput) {
        placedByCustomerInput.value = info.customer || "";
    }

    if (plumberInput) {
        plumberInput.value = info.plumber || "";
    }

    if (emcoEmailInput) {
        emcoEmailInput.value = info.email || "";
    }

    ["builder", "designer", "version"].forEach(id => {
        const input = document.getElementById(id);
        if (input) input.value = "";
    });

    return;
}

    const customerInput = document.getElementById("customer");
    const emailInput = document.getElementById("preparedByEmail");

    if (customerInput) customerInput.value = info.customer || "";
    if (emailInput) emailInput.value = info.email || "";
}

function extractPreparedBy(rows) {
    const firstPageRows = rows.filter(
        row => row.page === 1 && row.text
    );

    for (const row of firstPageRows) {
        const contactMatch = row.text.match(
            /\bContact\s*:?\s*(.+?)(?:\s+Sales Contact\s*:?.*)?$/i
        );

        if (contactMatch?.[1]) {
            return contactMatch[1].trim();
        }
    }

    const pageParts = firstPageRows.flatMap(row => row.parts || []);
    const maxX = Math.max(...pageParts.map(part => part.x), 0);

    const yValues = firstPageRows.map(row => row.y);
    const minY = Math.min(...yValues);
    const maxY = Math.max(...yValues);
    const topAreaLimit = minY + (maxY - minY) * 0.65;

    const upperRightRows = firstPageRows
        .filter(row =>
            row.y >= topAreaLimit &&
            (row.parts?.[0]?.x || 0) > maxX * 0.58
        )
        .sort((a, b) => b.y - a.y);

    for (const row of upperRightRows) {
        const candidate = row.text.trim();

        const looksLikeName =
            /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'.-]*(?:\s+[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'.-]*){1,3}$/.test(candidate);

        if (looksLikeName) {
            return candidate;
        }
    }

    return "";
}

function extractEmcoResponsibleName(rows) {
    const firstPageRows = rows.filter(row =>
        row.page === 1 && row.text
    );

    const responsibleRow = firstPageRows.find(row =>
        (row.parts || []).some(part =>
            /\bresponsible\b/i.test(part.text)
        )
    );

    if (!responsibleRow) return "";

    const responsiblePart = responsibleRow.parts.find(part =>
        /\bresponsible\b/i.test(part.text)
    );

    const namePattern =
        /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'.-]*(?:\s+[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'.-]*){1,3}$/;

    const nearbyRows = firstPageRows
        .filter(row =>
            row !== responsibleRow &&
            Math.abs(row.y - responsibleRow.y) <= 30
        )
        .sort((a, b) =>
            Math.abs(a.y - responsibleRow.y) -
            Math.abs(b.y - responsibleRow.y)
        );

    for (const row of nearbyRows) {
        const candidate = normalizeQuoteText(
            (row.parts || [])
                .filter(part =>
                    part.x >= responsiblePart.x - 5 &&
                    part.x < responsiblePart.x + 95
                )
                .map(part => part.text.trim())
                .filter(Boolean)
                .join(" ")
        );

        if (namePattern.test(candidate)) {
            return candidate;
        }
    }

    return "";
}

async function readQuote() {

    const file =
        document.getElementById("pdfFile").files[0];

    if (!file) {
        alert("Select a PDF first");
        return;
    }
const extractedProjectName = extractProjectNameFromFileName(file.name);

if (extractedProjectName) {
    document.getElementById("projectName").value =
        `${extractedProjectName}`;
}
   
    try {

        const pdf =
            await pdfjsLib
                .getDocument({
                    data: await file.arrayBuffer()
                })
                .promise;

        let rows = [];

        for (
            let pageNumber = 1;
            pageNumber <= pdf.numPages;
            pageNumber++
        ) {

            const page =
                await pdf.getPage(pageNumber);

            const content =
                await page.getTextContent();

            content.items.forEach(item => {

                rows.push({
                    text: (item.str || "").trim(),
                    x: item.transform[4],
                    y: Math.round(item.transform[5]),
                    page: pageNumber
                });

            });

        }

        const groupedRows =
            buildRowLines(rows);
       fillQuoteCoverInputs(extractQuoteCoverInfo(groupedRows));

   const isEmcoItemQuote =
    Boolean(findEmcoItemQuoteLayout(groupedRows));

const preparedByName = isEmcoItemQuote
    ? extractPreparedBy(groupedRows) ||
      extractEmcoContactName(groupedRows) ||
      extractEmcoResponsibleName(groupedRows)
    : extractEmcoResponsibleName(groupedRows) ||
      extractEmcoContactName(groupedRows) ||
      extractPreparedBy(groupedRows);
       
if (preparedByName) {
    const preparedByInput = document.getElementById("preparedBy");

    if (preparedByInput) {
        preparedByInput.value = preparedByName;
    }
}
       
       console.clear();

console.log(
    "========== PDF ROWS =========="
);

groupedRows.forEach(row => {

    console.log(row.text);

});

               const emcoOrderConfirmation =
    extractEmcoOrderConfirmation(groupedRows);

if (emcoOrderConfirmation) {
    detectedSections = emcoOrderConfirmation.sections;
    products = emcoOrderConfirmation.products;
} else {
    const emcoNameQuote = extractEmcoNameQuote(groupedRows);

    if (emcoNameQuote) {
        detectedSections = emcoNameQuote.sections;
        products = emcoNameQuote.products;
    } else {
        const emcoItemQuote = extractEmcoItemQuote(groupedRows);

        if (emcoItemQuote) {
            detectedSections = emcoItemQuote.sections;
            products = emcoItemQuote.products;
        } else {
            extractSections(groupedRows);
            products = extractProductsFromQuote(groupedRows);
        }
    }
}
       
        renderSections();
        renderProducts();

        console.clear();

        console.log(
            "========== SECTIONS =========="
        );

        console.table(
            detectedSections
        );

        alert(
            "PDF Loaded\n\nSections Found: " +
            detectedSections.length
        );

    }
    catch (error) {

        console.error(error);

        alert(
            "PDF Error: " +
            error.message
        );

    }

}

/* =====================================================
   BUILD ROWS
===================================================== */

function buildRowLines(items) {

    const grouped = [];

    items.forEach(item => {

        if (!item.text)
            return;

        let row =
            grouped.find(r =>

                r.page === item.page &&
                Math.abs(
                    r.y - item.y
                ) < 3

            );

        if (!row) {

            row = {

                page:
                    item.page,

                y:
                    item.y,

                parts: []

            };

            grouped.push(
                row
            );

        }

        row.parts.push(
            item
        );

    });

    grouped.forEach(row => {

        row.parts.sort(
            (a, b) =>
                a.x - b.x
        );

        row.text =
            row.parts
                .map(
                    p => p.text
                )
                .join(" ")
                .replace(/\s+/g, " ")
                .trim();

    });

    grouped.sort((a, b) => {

        if (
            a.page !== b.page
        ) {

            return (
                a.page -
                b.page
            );

        }

        return (
            b.y - a.y
        );

    });

    return grouped;

}

/* =====================================================
   SECTION DETECTOR
===================================================== */

function isSectionRow(text) {

    if (!text)
        return false;

    if (text.length < 4)
        return false;

    const cleaned =
        text.replace(/\s+/g, "");

    if (
        /^[A-Z]\d[A-Z]\d[A-Z]\d$/i.test(cleaned)
    ) {
        return false;
    }

    if (text.includes("$"))
        return false;

    if (/^\d/.test(text))
        return false;

    const upper =
        text.toUpperCase();

    const blocked = [

        "MODEL NUMBER",
        "PRODUCT DESCRIPTION",
        "PRICE",
        "CUSTOMER",
        "QUOTE",
        "ADDRESS",
        "DATE",
        "PAGE ",
        "SUB ",
        "TOTAL",
        "TAXES",
        "GRAND"

    ];

    if (
        blocked.some(
            word =>
                upper.includes(word)
        )
    ) {
        return false;
    }

    const words =
        text.split(" ");

    const validSingleWordSections = [

        "KITCHEN",
        "PANTRY",
        "BAR",
        "LAUNDRY",
        "BATHROOM",
        "BATH",
        "ENSUITE",
        "TOILETS",
        "TOILET",
        "FAUCET",
        "SINK"

    ];

    if (
        words.length === 1
    ) {

        if (
            !validSingleWordSections.includes(
                upper
            )
        ) {
            return false;
        }

    }

    const sectionKeywords = [

        "ROOM",
        "BATH",
        "BATHROOM",
        "ENSUITE",
        "SHOWER",
        "KITCHEN",
        "PANTRY",
        "BAR",
        "LAUNDRY",
        "POWDER",
        "FREIGHT"

    ];

    if (
        words.length > 1
    ) {

        const hasKeyword =
            sectionKeywords.some(
                keyword =>
                    upper.includes(
                        keyword
                    )
            );

        if (!hasKeyword)
            return false;

    }

    const uppercaseWords =
        words.filter(
            word =>
                /^[A-Z0-9&/+()-]+$/
                    .test(word)
        );

    return (
        words.length > 0 &&
        uppercaseWords.length ===
        words.length
    );

}
/* =====================================================
   EXTRACT SECTIONS
===================================================== */

function isProductRow(row) {
    const text = row.text.trim();

    const hasDescription =
        /[A-Za-z]{2,}/.test(text);

    const hasStandardQuantityAndPrice =
        /\s\d{1,3}\s+\$?\s?\d[\d,]*\.\d{2}/.test(text);

    const hasContractorQuantityAndPrice =
        /\s\d{1,3}\s+\d{1,3}@\$?\s?\d[\d,]*\.\d{2}/.test(text);

    return hasDescription &&
        (
            hasStandardQuantityAndPrice ||
            hasContractorQuantityAndPrice
        );
}

function isGenericSectionCandidate(text) {
    const value = text.trim();

    if (!value || value.includes("$")) {
        return false;
    }

    const upper = value.toUpperCase();

    const blocked = [
        "MODEL NUMBER",
        "PRODUCT DESCRIPTION",
        "CUSTOMER",
        "QUOTE",
        "ADDRESS",
        "DATE",
        "PAGE ",
        "SUB ",
        "TOTAL",
        "TAXES",
        "GRAND"
    ];

    if (blocked.some(word => upper.includes(word))) {
        return false;
    }

    const isDimensionHeader =
        /^\d{1,3}\s*[xX×]\s*\d{1,3}$/.test(value);

    const isShortNumericHeader =
        /^\d{1,3}$/.test(value);

    const isMeasurementTitle =
        /^\d{1,3}\s*(?:"|IN)?\s+[A-Z][A-Z0-9&+()'"., \/-]*$/i.test(value);

    if (
        isDimensionHeader ||
        isShortNumericHeader ||
        isMeasurementTitle
    ) {
        return true;
    }

    return value === upper &&
        /[A-Z]/.test(value) &&
        /^[A-Z0-9&+()'"., \/-]+$/.test(value);
}

function isProductContinuation(row, previousRow, layout = null) {
    if (
        !previousRow ||
        row.page !== previousRow.page ||
        !isProductRow(previousRow)
    ) {
        return false;
    }

    const currentStartX = row.parts?.[0]?.x;

    const previousParts = (previousRow.parts || [])
        .slice()
        .sort((a, b) => a.x - b.x);

    const previousDescriptionPart = layout
        ? previousParts.find(part =>
            part.x >= layout.descriptionX - 2 &&
            part.x < layout.quantityX - 2 &&
            /[A-Za-z]/.test(part.text)
        )
        : previousParts.slice(1).find(part =>
            /[A-Za-z]/.test(part.text) &&
            !/^\d{4,}$/.test(part.text.trim())
        );

    if (currentStartX === undefined || !previousDescriptionPart) {
        return false;
    }

    return Math.abs(currentStartX - previousDescriptionPart.x) <= 25;
}
function extractSections(rows) {
    detectedSections = [];

    const quoteLayout = findQuoteColumnLayout(rows);

    rows.forEach((row, index) => {
        const text = row.text.trim();
        const previousRow = rows[index - 1];
        const nextRow = rows[index + 1];

        const isContinuation =
            isProductContinuation(row, previousRow, quoteLayout);

        const alreadyDetected =
            isSectionRow(text) && !isContinuation;

        const detectedByLayout =
            !isContinuation &&
            nextRow &&
            row.page === nextRow.page &&
            isGenericSectionCandidate(text) &&
            isProductRow(nextRow);

        if (alreadyDetected || detectedByLayout) {
            const alreadyAdded = detectedSections.some(
                section => section.title === text
            );

            if (!alreadyAdded) {
                detectedSections.push({ title: text });
            }
        }
    });
}

/* =====================================================
   RENDER SECTIONS
===================================================== */

function renderSections() {
    const container = document.getElementById("sectionList");

    if (!container) return;

    document
        .getElementById("addSectionForm")
        ?.classList.remove("hidden");

    container.innerHTML = "";

    if (!detectedSections.length) {
        container.innerHTML = `
            <div class="empty-state">No sections detected yet</div>
        `;
        updateSectionDropdown();
        return;
    }

    detectedSections.forEach((section, index) => {
        const row = document.createElement("div");
        row.className = "section-item";

        const name = document.createElement("span");
        name.textContent = section.title;

        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.textContent = "Edit";
        editButton.addEventListener("click", () => editSection(index));

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.textContent = "Delete";
        deleteButton.addEventListener("click", () => deleteSection(index));

        row.append(name, editButton, deleteButton);
        container.appendChild(row);
    });

    updateSectionDropdown();
}

function editSection(index) {
    const section = detectedSections[index];

    if (!section) return;

    const newName = prompt("Enter the new section name:", section.title);

    if (newName === null) return;

    const trimmedName = newName.trim();

    if (!trimmedName) {
        alert("Section name cannot be empty.");
        return;
    }

    const oldName = section.title;
    section.title = trimmedName;

    products.forEach(product => {
        if (product.section === oldName) {
            product.section = trimmedName;
        }
    });

    renderSections();
    renderProducts();
}

function deleteSection(index) {
    const section = detectedSections[index];

    if (!section) return;

    const assignedProducts = products.filter(
        product => product.section === section.title
    );

    const message = assignedProducts.length
        ? `Delete "${section.title}" and its ${assignedProducts.length} assigned product(s)?`
        : `Delete section "${section.title}"?`;

    if (!confirm(message)) return;

    detectedSections.splice(index, 1);
    products = products.filter(
        product => product.section !== section.title
    );

    renderSections();
    renderProducts();
}
/* =====================================================
   RENDER PRODUCTS
===================================================== */

function normalizeSpecMatchValue(value) {
    return String(value || "")
        .replace(/\.[^.]+$/, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");
}

function getSpecMatchAliases(value) {
    const original = String(value || "")
        .replace(/\.[^.]+$/, "")
        .toUpperCase();

    const withoutFinish = original.replace(
        /-(?:CP|NA|BN|SN|BL|2MB|2BZ)$/i,
        ""
    );

    return [...new Set([original, withoutFinish]
        .map(normalizeSpecMatchValue)
        .filter(key => key.length >= 5 && /\d/.test(key))
    )];
}

function getBulkMatchIdentity(product) {
    const brand = normalizeSpecMatchValue(product.brand);
    const model = normalizeSpecMatchValue(
        product.modelNumber || product.model
    );

    if (model && model !== "MODELNOTIDENTIFIED") {
        return `MODEL:${brand}:${model}`;
    }

    const sku = normalizeSpecMatchValue(product.sku);
    return sku ? `SKU:${sku}` : "";
}

function getKohlerModelFamily(value) {
    const normalized = normalizeSpecMatchValue(value);
    const match = normalized.match(/^K\d{3,}/);

    return match ? match[0] : "";
}

function matchBulkSpecSheets() {
    const fileInput = document.getElementById("bulkSpecFiles");
    const status = document.getElementById("bulkMatchStatus");
    const files = Array.from(fileInput?.files || []);

    if (!status) return;

    if (!products.length) {
        status.textContent = "Read a quote before matching PDFs.";
        return;
    }

    if (!files.length) {
        status.textContent = "Select one or more PDF files first.";
        return;
    }

    let matchedCount = 0;
    const unmatched = [];
    const ambiguous = [];

    for (const file of files) {
        const fileName = normalizeSpecMatchValue(file.name);

        const exactMatches = products.filter(product => {
            const keys = [
                product.sku,
                product.modelNumber,
                product.model
            ].flatMap(getSpecMatchAliases);

            return keys.some(key => fileName.includes(key));
        });

        let matches = exactMatches;

        if (matches.length === 0) {
            const originalFileName =
                normalizeSpecMatchValue(file.name);
            const fileFamily =
                getKohlerModelFamily(file.name);

            if (originalFileName.includes("KOHLER") && fileFamily) {
                matches = products.filter(product => {
                    const productModels = [
                        product.sku,
                        product.modelNumber,
                        product.model
                    ];

                    return productModels.some(
                        model =>
                            getKohlerModelFamily(model) === fileFamily
                    );
                });
            }
        }

        if (matches.length > 0) {
    const identities = new Set(
        matches.map(getBulkMatchIdentity)
    );

    const sameProductRepeated =
        matches.length === 1 ||
        (
            identities.size === 1 &&
            !identities.has("")
        );

    if (sameProductRepeated) {
        matches.forEach(product => {
            if (!Array.isArray(product.specFiles)) {
                product.specFiles = [];
            }

            const alreadyAttached = product.specFiles.some(
                existingFile => existingFile.name === file.name
            );

            if (!alreadyAttached) {
                product.specFiles.push(file);
            }
        });

        matchedCount++;
    } else {
        ambiguous.push(file.name);
    }
} else {
    unmatched.push(file.name);
}
       
            const product = matches[0];

            if (!Array.isArray(product.specFiles)) {
                product.specFiles = [];
            }

            product.specFiles.push(file);
            matchedCount++;
        } else if (matches.length > 1) {
            ambiguous.push(file.name);
        } else {
            unmatched.push(file.name);
        }
    }

    renderProducts();

    const messages = [
        `${matchedCount} PDF(s) matched automatically.`,
        `${unmatched.length} unmatched.`,
        `${ambiguous.length} need review.`
    ];

    if (unmatched.length) {
        messages.push(`No match: ${unmatched.join(", ")}`);
    }

    if (ambiguous.length) {
        messages.push(
            `Multiple possible matches: ${ambiguous.join(", ")}`
        );
    }

    status.textContent = messages.join("\n");
}
   
function renderProducts() {
    const container = document.getElementById("productsContainer");

    if (!container) return;

    container.innerHTML = "";

    if (!products.length) {
        container.innerHTML = `
            <div class="empty-state">No products loaded yet</div>
        `;
        return;
    }

    const groups = new Map();

    products.forEach(product => {
        const sectionName = product.section || "Section not identified";

        if (!groups.has(sectionName)) {
            groups.set(sectionName, []);
        }

        groups.get(sectionName).push(product);
    });

    groups.forEach((sectionProducts, sectionName) => {
        const sectionCard = document.createElement("div");
        sectionCard.className = "product-section";

        const heading = document.createElement("h4");
        heading.textContent = sectionName;
        sectionCard.appendChild(heading);

        const tableWrapper = document.createElement("div");
        tableWrapper.className = "product-table-wrapper";

        const table = document.createElement("table");
        table.className = "product-table";
        table.innerHTML = `
            <thead>
                <tr>
                    <th>Brand</th>
                    <th>Model Number</th>
                    <th>Description</th>
                    <th>Spec Sheet Status</th>
                    <th>Actions</th>
                </tr>
            </thead>
        `;

        const body = document.createElement("tbody");

        sectionProducts.forEach(product => {
            const productIndex = products.indexOf(product);
            const row = document.createElement("tr");

            const brandCell = document.createElement("td");
            brandCell.textContent = product.brand || "Brand not identified";

            const modelCell = document.createElement("td");
            modelCell.textContent = product.model || "Model not identified";

            const descriptionCell = document.createElement("td");
            descriptionCell.textContent = product.description || "";

            const statusCell = document.createElement("td");
            const statusSelect = document.createElement("select");
            statusSelect.className = "spec-status-select";

            [
                "Not searched",
                "Search opened",
                "Found on official site",
                "Not found",
                "Needs review"
            ].forEach(status => {
                const option = document.createElement("option");
                option.value = status;
                option.textContent = status;
                statusSelect.appendChild(option);
            });

            statusSelect.value = product.specSearchStatus || "Not searched";
            statusSelect.addEventListener("change", event => {
                product.specSearchStatus = event.target.value;
            });
            statusCell.appendChild(statusSelect);

            const actionsCell = document.createElement("td");

            const searchButton = document.createElement("button");
            searchButton.type = "button";
            searchButton.className = "search-spec-button";
            searchButton.textContent = "Find Official Spec";
            searchButton.addEventListener("click", () => {
                openSpecSearch(productIndex);
            });

            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.className = "delete-product-button";
            deleteButton.textContent = "Delete";
            deleteButton.addEventListener("click", () => {
                deleteProduct(productIndex);
            });

            actionsCell.append(searchButton, deleteButton);
            row.append(
                brandCell,
                modelCell,
                descriptionCell,
                statusCell,
                actionsCell
            );
            body.appendChild(row);
        });

        table.appendChild(body);
        tableWrapper.appendChild(table);
        sectionCard.appendChild(tableWrapper);
        container.appendChild(sectionCard);
    });
}
function deleteProduct(index) {
    const product = products[index];

    if (!product) return;

    const productName = product.modelNumber || product.model || "this product";

    if (!confirm(`Delete "${productName}" from "${product.section}"?`)) {
        return;
    }

    products.splice(index, 1);
    renderProducts();
}

function openSpecSearch(index) {
    const product = products[index];

    if (!product) return;

    const brand =
        product.brand && product.brand !== "Brand not identified"
            ? product.brand
            : "";

    const model =
        product.modelNumber ||
        (
            product.model && product.model !== "Model not identified"
                ? product.model
                : ""
        );

    const description = model
        ? ""
        : (product.description || "").slice(0, 100);

    const query = [
        brand,
        model,
        description,
        "official product specification sheet PDF"
    ]
        .filter(Boolean)
        .join(" ");

    const searchUrl =
        `https://www.google.com/search?q=${encodeURIComponent(query)}`;

    product.specSearchStatus = "Search opened";

    const searchTab = window.open(searchUrl, "_blank");

    if (searchTab) {
        searchTab.opener = null;
    }

    renderProducts();
}
/* =====================================================
   PRODUCT EXTRACTION
===================================================== */

const QUOTE_PRODUCT_BRANDS = [
    { name: "Riobel Pro", aliases: ["Riobel Pro"] },
    { name: "Fluid", aliases: ["Fluid"] },
    { name: "Gerber", aliases: ["Gerber", "Globe Union"] },
    { name: "Fiora", aliases: ["Fiora", "AD Waters"] },
    { name: "Kohler", aliases: ["Kohler"] },
    { name: "Riobel", aliases: ["Riobel"] },
    { name: "MAAX", aliases: ["Maax"] },
    { name: "Delta", aliases: ["Delta"] },
    { name: "Blanco", aliases: ["Blanco"] },
    { name: "Moen", aliases: ["Moen"] },
    { name: "TOTO", aliases: ["Toto"] },
    { name: "ICO", aliases: ["Ico"] },
    { name: "Kindred", aliases: ["Kindred"] },
    { name: "Franke", aliases: ["Franke"] },
    { name: "Stonewood", aliases: ["Stonewood"] },
    { name: "Brizo", aliases: ["Brizo"] },
    { name: "Kartners", aliases: ["Kartners"] },
    { name: "Emtek", aliases: ["Emtek"] },
    { name: "Mainline", aliases: ["Mainline", "Luxart"] },
    { name: "Hansgrohe", aliases: ["Hansgrohe"] },
    { name: "Pro Chef", aliases: ["Pro Chef"] },
    { name: "Julien", aliases: ["Julien"] },
    { name: "Hytec", aliases: ["Hytec"] },
    { name: "Cheviot", aliases: ["Cheviot"] },
    { name: "Valley Acrylic", aliases: ["Valley Acrylic"] },
    { name: "Kallista", aliases: ["Kallista"] },
    { name: "Acritec", aliases: ["Acritec"] },
    { name: "Vernon", aliases: ["Vernon"] },
    { name: "Native Trails", aliases: ["Native Trails"] },
    { name: "Robern", aliases: ["Robern"] },
    { name: "Fleurco", aliases: ["Fleurco"] },
    { name: "InSinkErator", aliases: ["Insinkerator"] },
    { name: "Mountain Plumbing", aliases: ["Mountain Plumbing"] },
    { name: "Aquabrass", aliases: ["Aquabrass"] },
    { name: "Sterling", aliases: ["Sterling"] },
    { name: "Mr. Steam", aliases: ["Mr Steam"] },
    { name: "Zomodo", aliases: ["Zomodo"] },
    { name: "ThermaSol", aliases: ["Thermasol"] },
    { name: "Relax-a-Mist", aliases: ["Relax-a-mist"] },
    { name: "Rheem", aliases: ["Rheem"] },
    { name: "Bradford White", aliases: ["Bradford White"] },
    { name: "Rehau", aliases: ["Rehau"] },
    { name: "Milwaukee", aliases: ["Milwaukee"] },
    { name: "Canplas", aliases: ["Canplas"] },
    { name: "Charlotte", aliases: ["Charlotte"] },
    { name: "Victaulic", aliases: ["Victaulic"] },
    { name: "IPEX", aliases: ["Ipex"] },
    { name: "BMI", aliases: ["BMI"] },
    { name: "Watts", aliases: ["Watts"] },
    { name: "Zurn", aliases: ["Zurn"] },
    { name: "Navien", aliases: ["Navien"] },
    { name: "Viega", aliases: ["Viega"] },
    { name: "Liberty Pumps", aliases: ["Liberty Pumps"] },
    { name: "Grundfos", aliases: ["Grundfos"] },
    { name: "Sioux Chief", aliases: ["Sioux Chief"] },
    { name: "Oakville Stamping", aliases: ["Oakville Stamping"] }
];

function normalizeQuoteText(value) {
    return (value || "")
        .replace(/\s+/g, " ")
        .trim();
}

function findQuoteBrand(description) {
    const text = normalizeQuoteText(description).toUpperCase();

    for (const brand of QUOTE_PRODUCT_BRANDS) {
        for (const alias of brand.aliases) {
            if (text.includes(alias.toUpperCase())) {
                return {
                    name: brand.name,
                    alias
                };
            }
        }
    }

    return null;
}

function findQuoteModel(value) {
    const text = normalizeQuoteText(value)
        .toUpperCase()
        .replace(/\s*-\s*/g, "-")
        .replace(/\s*\/\s*/g, "/")
        .replace(/\s*#\s*/g, "#");

    const tokens =
        text.match(/\b[A-Z0-9]+(?:(?:[-/]|#)[A-Z0-9]+)*\b/g) || [];

    const validTokens = tokens.filter(token =>
        token.length >= 4 &&
        /\d/.test(token) &&
        (/[A-Z]/.test(token) || /^\d{4,}$/.test(token))
    );

    return (
        validTokens.find(token => token.includes("#")) ||
        validTokens.find(token => token.includes("-") && /[A-Z]/.test(token)) ||
        validTokens.find(token => token.includes("-")) ||
        validTokens[0] ||
        ""
    );
}

function findModelInQuoteModelColumn(value) {
    const text = normalizeQuoteText(value)
        .toUpperCase()
        .replace(/\s*-\s*/g, "-")
        .replace(/\s*\/\s*/g, "/");

    const hyphenatedModel = text.match(
        /\b[A-Z0-9]+(?:[-/][A-Z0-9]+)+\b/
    )?.[0];

    if (hyphenatedModel && /\d/.test(hyphenatedModel)) {
        return hyphenatedModel;
    }

    return findQuoteModel(value);
}

function findModelInDescription(description, brandMatch) {
    let text = normalizeQuoteText(description)
        .toUpperCase()
        .replace(/\s*-\s*/g, "-");

    if (brandMatch) {
        const brandPosition = text.indexOf(
            brandMatch.alias.toUpperCase()
        );

        if (brandPosition >= 0) {
            text = text.slice(
                brandPosition + brandMatch.alias.length
            );
        }
    }

    const tokens =
        text.match(/\b[A-Z0-9]+(?:[-/][A-Z0-9]+)*\b/g) || [];

    const validTokens = tokens.filter(token =>
        token.length >= 4 && /\d/.test(token)
    );

    return (
        validTokens.find(token => token.includes("-") && /[A-Z]/.test(token)) ||
        validTokens.find(token => token.includes("-")) ||
        validTokens.find(token => /[A-Z]/.test(token)) ||
        ""
    );
}

function findQuoteColumnLayout(pageRows) {
    for (const row of pageRows) {
        const parts = row.parts || [];

        const modelHeader = parts.find(part =>
            /MODEL\s*NUMBER/i.test(part.text)
        );

        const descriptionHeader = parts.find(part =>
            /PRODUCT\s*DESCRIPTION/i.test(part.text)
        );

        const quantityHeader = parts.find(part =>
            /\bQTY\b/i.test(part.text)
        );

        if (
            modelHeader &&
            descriptionHeader &&
            quantityHeader
        ) {
            return {
                modelX: modelHeader.x,
                descriptionX: descriptionHeader.x,
                quantityX: quantityHeader.x
            };
        }
    }

    return null;
}

function getQuoteProductCells(row, layout) {
    const parts = (row.parts || []).slice().sort((a, b) => a.x - b.x);

    if (!layout) {
        return {
            model: "",
            description: row.text || ""
        };
    }

    const modelParts = [];
    const descriptionParts = [];

    parts.forEach(part => {
        if (
            part.x >= layout.modelX - 2 &&
            part.x < layout.descriptionX - 2
        ) {
            modelParts.push(part.text);
        } else if (
            part.x >= layout.descriptionX - 2 &&
            part.x < layout.quantityX - 2
        ) {
            descriptionParts.push(part.text);
        }
    });

    return {
        model: normalizeQuoteText(modelParts.join(" ")),
        description: normalizeQuoteText(descriptionParts.join(" "))
    };
}

function extractProductsFromQuote(rows) {
    const extractedProducts = [];
    const pageRows = new Map();

    rows.forEach(row => {
        if (!pageRows.has(row.page)) {
            pageRows.set(row.page, []);
        }

        pageRows.get(row.page).push(row);
    });

    const pageLayouts = new Map();

    pageRows.forEach((rowsOnPage, pageNumber) => {
        pageLayouts.set(
            pageNumber,
            findQuoteColumnLayout(rowsOnPage)
        );
    });

    let activeSection = "";
    let activeProduct = null;
    let activeLayout = null;

    for (let index = 0; index < rows.length; index++) {
        const row = rows[index];
        const text = normalizeQuoteText(row.text);

        if (!text) continue;

        const matchingSection = (detectedSections || []).find(section =>
            normalizeQuoteText(section.title).toUpperCase() ===
            text.toUpperCase()
        );

        if (matchingSection) {
            activeSection = matchingSection.title;
            activeProduct = null;
            continue;
        }

        const pageLayout = pageLayouts.get(row.page);

        if (pageLayout) {
            activeLayout = pageLayout;
        }

        if (
            /MODEL\s*NUMBER/i.test(text) &&
            /PRODUCT\s*DESCRIPTION/i.test(text)
        ) {
            activeProduct = null;
            continue;
        }

        const productRow =
            typeof isProductRow === "function" &&
            isProductRow(row);

        if (!productRow) {
            const closeToPreviousProduct =
                activeProduct &&
                activeProduct.page === row.page &&
                activeProduct.lastIndex === index - 1 &&
                Math.abs(row.y - activeProduct.lastY) <= 20;

            if (closeToPreviousProduct) {
                const cells = getQuoteProductCells(row, activeLayout);
                const continuation = normalizeQuoteText(cells.description);

                const isFooterText =
                    /terms and conditions|all prices are subject|in no event|https?:\/\/|www\.|signature|grand total|subtotal/i
                        .test(continuation);

                if (continuation && !isFooterText) {
                    activeProduct.description = normalizeQuoteText(
                        `${activeProduct.description} ${continuation}`
                    );

                    activeProduct.lastIndex = index;
                    activeProduct.lastY = row.y;
                } else {
                    activeProduct = null;
                }
            } else {
                activeProduct = null;
            }

            continue;
        }

        const cells = getQuoteProductCells(row, activeLayout);
       const rawDescription = normalizeQuoteText(
    cells.description || text
);

const skuMatch = rawDescription.match(/^(\d{7})(?=\s|$)/);
const sku = skuMatch ? skuMatch[1] : "";

const description = sku
    ? rawDescription.replace(/^\d{7}\s*/, "").trim()
    : rawDescription;

        const brandMatch = findQuoteBrand(description);

        const modelFromDescription = findQuoteModel(description);

const model =
    (modelFromDescription.includes("#") ? modelFromDescription : "") ||
    findModelInQuoteModelColumn(cells.model) ||
    findModelInDescription(description, brandMatch);

        const brand = brandMatch
            ? brandMatch.name
            : "Brand not identified";

        const section = activeSection || "Section not identified";
        const normalizedModel = model.toUpperCase();

        const identity = normalizedModel
            ? `MODEL:${normalizedModel}`
            : `DESCRIPTION:${description.toUpperCase()}`;

        const duplicate = extractedProducts.some(product =>
            product.section === section &&
            product.identity === identity
        );

        if (duplicate) {
            activeProduct = null;
            continue;
        }

        const product = {
            section,
            sku,
            brand,
            model: model || "Model not identified",
            modelNumber: model,
            description,
            page: row.page,
            lastY: row.y,
            lastIndex: index,
            identity,
            reviewRequired: !brandMatch || !model
        };

        extractedProducts.push(product);
        activeProduct = product;
    }

    return extractedProducts;
}

/* =====================================================
   UPDATE DROPDOWN
===================================================== */

function findEmcoItemQuoteLayout(rows) {
    for (const row of rows) {
        const parts = row.parts || [];
        const findPart = expression =>
            parts.find(part => expression.test(part.text.trim()));

        const item = findPart(/^ITEM$/i);
        const quantity = findPart(/^QTY$/i);
        const part = findPart(/^PART$/i) || findPart(/^PART\s+NUMBER$/i);
        const description = findPart(/^DESCRIPTION$/i);
        const price = findPart(/^PRICE\s*\/\s*UNIT$/i) || findPart(/^PRICE$/i);
        const total = findPart(/^TOTAL$/i);

        if (item && quantity && part && description && price && total) {
            return {
                itemX: item.x,
                quantityX: quantity.x,
                partNumberX: part.x,
                descriptionX: description.x,
                priceX: price.x,
                totalX: total.x
            };
        }
    }

    return null;
}

function isEmcoItemQuoteSectionCode(text) {
    const value = normalizeQuoteText(text).toUpperCase();

    return /^(?:[A-Z]{1,6}(?:-[A-Z0-9]+)+(?:\/[A-Z0-9]+)?|[A-Z]{2,8})$/.test(value);
}

function findEmcoNameQuoteLayout(rows) {
    for (const row of rows) {
        const parts = row.parts || [];

        const itemNumber = parts.find(part =>
            /^ITEM(?:\s+NUMBER)?$/i.test(part.text.trim())
        );

        const name = parts.find(part =>
            /^NAME$/i.test(part.text.trim())
        );

        const quantity = parts.find(part =>
            /^QUANTITY$/i.test(part.text.trim())
        );

        if (itemNumber && name && quantity) {
            return {
                itemNumberX: itemNumber.x,
                nameX: name.x,
                quantityX: quantity.x
            };
        }
    }

    return null;
}

function getEmcoNameQuoteSectionTitle(text) {
    const value = normalizeQuoteText(text);
    const match = value.match(/^\*{3,}\s*(.*?)\s*\*{3,}$/);

    return match ? normalizeQuoteText(match[1]) : "";
}

function extractEmcoContactName(rows) {
    const firstPageRows = rows.filter(row =>
        row.page === 1 && row.text
    );

    const contactRow = firstPageRows.find(row =>
        (row.parts || []).some(part =>
            /\bcontact\b/i.test(part.text)
        )
    );

    if (!contactRow) return "";

    const contactPart = contactRow.parts.find(part =>
        /\bcontact\b/i.test(part.text)
    );

    const namePattern =
        /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'.-]*(?:\s+[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'.-]*){1,3}$/;

    const nearbyRows = firstPageRows
        .filter(row =>
            row !== contactRow &&
            Math.abs(row.y - contactRow.y) <= 30
        )
        .sort((a, b) =>
            Math.abs(a.y - contactRow.y) -
            Math.abs(b.y - contactRow.y)
        );

    for (const row of nearbyRows) {
        const candidate = normalizeQuoteText(
            (row.parts || [])
                .filter(part =>
                    part.x >= contactPart.x - 30 &&
                    part.x < contactPart.x + 75
                )
                .map(part => part.text.trim())
                .filter(Boolean)
                .join(" ")
        );

        if (namePattern.test(candidate)) {
            return candidate;
        }
    }

    return "";
}

function findEmcoOrderConfirmationLayout(rows) {
    const isOrderConfirmation = rows.some(row =>
        /\bORDER\s+CONFIRMATION\b/i.test(row.text)
    );

    const hasResponsible = rows.some(row =>
        (row.parts || []).some(part =>
            /\bresponsible\b/i.test(part.text)
        )
    );

    if (!isOrderConfirmation || !hasResponsible) {
        return null;
    }

    for (let index = 0; index < rows.length; index++) {
        const parts = rows[index].parts || [];

        const line = parts.find(part =>
            /^LINE$/i.test(part.text.trim())
        );

        const itemNumber = parts.find(part =>
            /^ITEM(?:\s+NUMBER)?$/i.test(part.text.trim())
        );

        const name = parts.find(part =>
            /^NAME$/i.test(part.text.trim())
        );

        const quantity = parts.find(part =>
            /^QUANTITY$/i.test(part.text.trim())
        );

        if (line && itemNumber && name && quantity) {
            return {
                lineX: line.x,
                itemNumberX: itemNumber.x,
                nameX: name.x,
                quantityX: quantity.x,
                headerIndex: index
            };
        }
    }

    return null;
}

function extractEmcoOrderConfirmation(rows) {
    const layout = findEmcoOrderConfirmationLayout(rows);

    if (!layout) return null;

    const extractedProducts = [];

    for (
    let index = layout.headerIndex + 1;
    index < rows.length;
    index++
) {
    const row = rows[index];

    const linePart = (row.parts || []).find(part =>
        part.x >= layout.lineX - 3 &&
        part.x < layout.itemNumberX - 3 &&
        /^\d{1,3}$/.test(part.text.trim())
    );

    if (!linePart) continue;
        const skuPart = (row.parts || []).find(part =>
            part.x >= layout.itemNumberX - 3 &&
            part.x < layout.nameX - 3 &&
            /^(?:\d{7}|X[A-Z0-9-]+)$/i.test(part.text.trim())
        );

        if (!skuPart) continue;

        const nameRows = rows
            .filter(candidate =>
                candidate.page === row.page &&
                Math.abs(candidate.y - row.y) <= 12
            )
            .sort((a, b) => b.y - a.y);

        const name = normalizeQuoteText(
            nameRows
                .flatMap(candidate =>
                    (candidate.parts || [])
                        .filter(part =>
                            part.x >= layout.nameX - 3 &&
                            part.x < layout.quantityX - 3
                        )
                        .map(part => part.text)
                )
                .join(" ")
        );

        if (!name) continue;

        const brandMatch = findQuoteBrand(name);
        const model = findQuoteModel(name);
        const itemNumber = skuPart.text.trim().toUpperCase();

const identity = itemNumber === "ZX1"
    ? `DESCRIPTION:${name.toUpperCase()}`
    : `SKU:${itemNumber}`;

        const duplicate = extractedProducts.some(product =>
            product.identity === identity
        );

        if (duplicate) continue;

        extractedProducts.push({
            section: "Items",
            brand: brandMatch ? brandMatch.name : "Brand not identified",
            model: model || "Model not identified",
            modelNumber: model,
            sku: skuPart.text.trim(),
            description: name,
            page: row.page,
            identity,
            reviewRequired: !brandMatch || !model
        });
    }

    return {
        sections: [],
        products: extractedProducts
    };
}

function extractEmcoNameQuote(rows) {
    const layout = findEmcoNameQuoteLayout(rows);

    if (!layout) return null;

    const sections = [];
    const extractedProducts = [];
    let activeSection = "";

   const hasSectionMarkers = rows.some(row =>
    getEmcoNameQuoteSectionTitle(row.text)
);

const fallbackSection = hasSectionMarkers
    ? "Section not identified"
    : "Items";

    for (const row of rows) {
        const sectionTitle = getEmcoNameQuoteSectionTitle(row.text);

        if (sectionTitle) {
            activeSection = sectionTitle;

            if (!sections.some(section =>
                section.title.toUpperCase() === sectionTitle.toUpperCase()
            )) {
                sections.push({ title: sectionTitle });
            }

            continue;
        }

        const skuPart = (row.parts || []).find(part =>
            part.x >= layout.itemNumberX - 3 &&
            part.x < layout.nameX - 3 &&
            /^(?:\d{7}|ZX1)$/i.test(part.text.trim())
        );

        if (!skuPart) continue;

        const nameRows = rows
            .filter(candidate =>
                candidate.page === row.page &&
                Math.abs(candidate.y - row.y) <= 12 &&
                !getEmcoNameQuoteSectionTitle(candidate.text)
            )
            .sort((a, b) => b.y - a.y);

        const name = normalizeQuoteText(
            nameRows
                .flatMap(candidate =>
                    (candidate.parts || [])
                        .filter(part =>
                            part.x >= layout.nameX - 3 &&
                            part.x < layout.quantityX - 3
                        )
                        .map(part => part.text)
                )
                .join(" ")
        );

        if (!name) continue;

        const brandMatch = findQuoteBrand(name);
        const model = findQuoteModel(name);
        const section = activeSection || fallbackSection;
        const itemNumber = skuPart.text.trim().toUpperCase();

const identity = itemNumber === "ZX1"
    ? `DESCRIPTION:${name.toUpperCase()}`
    : `SKU:${itemNumber}`;

        const duplicate = extractedProducts.some(product =>
            product.section === section &&
            product.identity === identity
        );

        if (duplicate) continue;

        extractedProducts.push({
            section,
            brand: brandMatch ? brandMatch.name : "Brand not identified",
            model: model || "Model not identified",
            modelNumber: model,
            sku: skuPart.text.trim(),
            description: name,
            page: row.page,
            identity,
            reviewRequired: !brandMatch || !model
        });
    }

    return {
        sections,
        products: extractedProducts
    };
}

function getEmcoItemQuoteRow(row, layout) {
    const parts = (row.parts || []).slice().sort((a, b) => a.x - b.x);
    const quantityParts = [];
    const skuParts = [];
    const descriptionParts = [];

    parts.forEach(part => {
        if (
            part.x >= layout.quantityX - 3 &&
            part.x < layout.partNumberX - 3
        ) {
            quantityParts.push(part.text);
        } else if (
            part.x >= layout.partNumberX - 3 &&
            part.x < layout.descriptionX - 3
        ) {
            skuParts.push(part.text);
        } else if (
            part.x >= layout.descriptionX - 3 &&
            part.x < layout.priceX - 3
        ) {
            descriptionParts.push(part.text);
        }
    });

    const priceExists = parts.some(part =>
        part.x >= layout.priceX - 3 &&
        part.x < layout.totalX - 3 &&
        /\$?\d[\d,]*\.\d{2}/.test(part.text)
    );

    const quantity = normalizeQuoteText(quantityParts.join(" "));
    const description = normalizeQuoteText(descriptionParts.join(" "));

    return {
        quantity,
        sku: normalizeQuoteText(skuParts.join(" ")),
        description,
        isProductRow:
            /^\d{1,3}$/.test(quantity) &&
            /[A-Za-z]{2,}/.test(description) &&
            priceExists
    };
}

function extractEmcoItemQuote(rows) {
    const layout = findEmcoItemQuoteLayout(rows);
    if (!layout) return null;

    const sections = [];
    const extractedProducts = [];
    let activeSection = "";
    let activeProduct = null;
    let currentPage = 0;

    for (const row of rows) {
        const text = normalizeQuoteText(row.text);

        if (!text || row.page === 1) continue;

        if (row.page !== currentPage) {
            currentPage = row.page;
            activeProduct = null;
        }

        if (isEmcoItemQuoteSectionCode(text)) {
            activeSection = text;

            if (!sections.some(section => section.title === text)) {
                sections.push({ title: text });
            }

            activeProduct = null;
            continue;
        }

        const cells = getEmcoItemQuoteRow(row, layout);

        if (cells.isProductRow) {
            const description = cells.description;
           const skuMatch = cells.sku.match(/\b(\d{7})\b/);
const sku = skuMatch ? skuMatch[1] : "";
            const brandMatch = findQuoteBrand(description);
            const model = findQuoteModel(description);
            const section = activeSection || "Section not identified";
            const identity = model
                ? `MODEL:${model.toUpperCase()}`
                : `DESCRIPTION:${description.toUpperCase()}`;

            const duplicate = extractedProducts.some(product =>
                product.section === section &&
                product.identity === identity
            );

            if (duplicate) {
                activeProduct = null;
                continue;
            }

            activeProduct = {
                section,
                brand: brandMatch
                    ? brandMatch.name
                    : "Brand not identified",
                model: model || "Model not identified",
                modelNumber: model,
                sku,
                description,
                page: row.page,
                lastY: row.y,
                identity,
                reviewRequired: !brandMatch || !model
            };

            extractedProducts.push(activeProduct);
            continue;
        }

        const isInstructionOrTotal =
            /^(SPECIFY\b|ALTERNATE\b|TOTAL\b|GRAND TOTAL\b|ALL TAXES\b)/i.test(text);

        const continuation = cells.description;
        const canContinueDescription =
            activeProduct &&
            activeProduct.page === row.page &&
            Math.abs(row.y - activeProduct.lastY) <= 20 &&
            continuation &&
            !isInstructionOrTotal;

        if (canContinueDescription) {
            activeProduct.description = normalizeQuoteText(
                `${activeProduct.description} ${continuation}`
            );
            activeProduct.lastY = row.y;
        } else if (isInstructionOrTotal || !continuation) {
            activeProduct = null;
        }
    }

    return { sections, products: extractedProducts };
}

function updateSectionDropdown() {

    const select =
        document.getElementById(
            "manualSection"
        );

    if (!select)
        return;

    select.innerHTML = "";

    detectedSections.forEach(
        section => {

            const option =
                document.createElement(
                    "option"
                );

            option.value =
                section.title;

            option.textContent =
                section.title;

            select.appendChild(
                option
            );

        }
    );

}

/* =====================================================
   MANUAL SECTION
===================================================== */

function showAddSection() {
    const form = document.getElementById("addSectionForm");
    const input = document.getElementById("sectionName");

    if (!form) return;

    form.classList.remove("hidden");
    input?.focus();
}

function cancelAddSection() {
    const input = document.getElementById("sectionName");

    if (input) {
        input.value = "";
        input.focus();
    }
}

function addSection() {
    const input = document.getElementById("sectionName");
    const name = input.value.trim();

    if (!name) {
        alert("Enter a section name.");
        return;
    }

    detectedSections.push({ title: name });

    renderSections();
    cancelAddSection();
}

/* =====================================================
   MANUAL PRODUCT
===================================================== */

function showAddProduct() {

    document
        .getElementById(
            "manualProductCard"
        )
        .classList
        .remove(
            "hidden"
        );

}

function addProduct() {
    const sectionSelect = document.getElementById("manualSection");

    if (!sectionSelect) return;

    let section = sectionSelect.value.trim();

    const hasSectionOptions = Array.from(sectionSelect.options).some(
        option => option.value.trim()
    );

    if (!hasSectionOptions) {
        const itemsOption = document.createElement("option");
        itemsOption.value = "Items";
        itemsOption.textContent = "Items";
        sectionSelect.appendChild(itemsOption);
        sectionSelect.value = "Items";
        section = "Items";
    }

    const brand = document.getElementById("manualBrand").value.trim();
    const model = document.getElementById("manualModel").value.trim();

    if (!section || !brand || !model) {
        return;
    }

    products.push({
        section,
        brand,
        model
    });

    renderProducts();

    document.getElementById("manualBrand").value = "";
    document.getElementById("manualModel").value = "";
}

/* =====================================================
   INIT
===================================================== */

document
    .getElementById("pdfFile")
    ?.addEventListener("change", fillProjectNameFromSelectedFile);
document
    .getElementById("bulkMatchButton")
    ?.addEventListener("click", matchBulkSpecSheets);

renderSections();
renderProducts();
