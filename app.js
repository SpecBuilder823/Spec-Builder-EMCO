/* =====================================================
   GLOBAL DATA
===================================================== */

let detectedSections = [];
let products = [];

/* =====================================================
   PDF IMPORT
===================================================== */

async function readQuote() {

    const file =
        document.getElementById("pdfFile").files[0];

    if (!file) {
        alert("Select a PDF first");
        return;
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
       
       console.clear();

console.log(
    "========== PDF ROWS =========="
);

groupedRows.forEach(row => {

    console.log(row.text);

});

        extractSections(
            groupedRows
        );

        renderSections();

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

    const hasQuantityAndPrice =
        /\s\d{1,3}\s+\$?\s?\d[\d,]*\.\d{2}/.test(text);

    return hasDescription && hasQuantityAndPrice;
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

function isProductContinuation(row, previousRow) {
    if (
        !previousRow ||
        row.page !== previousRow.page ||
        !isProductRow(previousRow)
    ) {
        return false;
    }

    const currentStartX = row.parts?.[0]?.x;

    const previousDescriptionPart = previousRow.parts?.find(part =>
        /[A-Za-z]/.test(part.text) &&
        !/^\d{4,}$/.test(part.text.trim())
    );

    if (currentStartX === undefined || !previousDescriptionPart) {
        return false;
    }

    return Math.abs(currentStartX - previousDescriptionPart.x) <= 10;
}

function extractSections(rows) {
    detectedSections = [];

    rows.forEach((row, index) => {
        const text = row.text.trim();
        const previousRow = rows[index - 1];
        const nextRow = rows[index + 1];

        const alreadyDetected = isSectionRow(text);

        const detectedByLayout =
            nextRow &&
            row.page === nextRow.page &&
            isGenericSectionCandidate(text) &&
            isProductRow(nextRow) &&
            !isProductContinuation(row, previousRow);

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

function renderProducts() {

    const container =
        document.getElementById(
            "productsContainer"
        );

    if (!container)
        return;

    if (
        !products.length
    ) {

        container.innerHTML =
            `
            <div class="empty-state">
                No products loaded yet
            </div>
            `;

        return;

    }

    container.innerHTML =
        "";

    products.forEach(
        product => {

            const card =
                document.createElement(
                    "div"
                );

            card.className =
                "product-item";

            card.innerHTML =
                `
                <strong>
                    ${product.section}
                </strong>
                <br>
                ${product.brand}
                <br>
                ${product.model}
                `;

            container.appendChild(
                card
            );

        }
    );

}

/* =====================================================
   UPDATE DROPDOWN
===================================================== */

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

    document
        .getElementById(
            "addSectionCard"
        )
        .classList
        .remove(
            "hidden"
        );

}

function addSection() {

    const input =
        document.getElementById(
            "sectionName"
        );

    const name =
        input.value.trim();

    if (!name)
        return;

    detectedSections.push({

        title:
            name

    });

    renderSections();

    input.value = "";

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

    const section =
        document.getElementById(
            "manualSection"
        ).value;

    const brand =
        document
            .getElementById(
                "manualBrand"
            )
            .value
            .trim();

    const model =
        document
            .getElementById(
                "manualModel"
            )
            .value
            .trim();

    if (
        !section ||
        !brand ||
        !model
    ) {
        return;
    }

    products.push({

        section,
        brand,
        model

    });

    renderProducts();

    document.getElementById(
        "manualBrand"
    ).value = "";

    document.getElementById(
        "manualModel"
    ).value = "";

}

/* =====================================================
   INIT
===================================================== */

renderSections();
renderProducts();
