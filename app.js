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

        detectedSections = [];
        products = [];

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
                await pdf.getPage(
                    pageNumber
                );

            const content =
                await page.getTextContent();

            content.items.forEach(item => {

                rows.push({
                    text:
                        (item.str || "")
                        .trim(),
                    x:
                        item.transform[4],
                    y:
                        Math.round(
                            item.transform[5]
                        ),
                    page:
                        pageNumber
                });

            });
        }

        buildSections(rows);

        renderSections();
        renderProducts();

        alert(
            "Loaded " +
            detectedSections.length +
            " sections and " +
            products.length +
            " products"
        );

    }
    catch (error) {

        console.error(error);

        alert(
            "Error reading PDF"
        );

    }
}

/* =====================================================
   BUILD SECTIONS
===================================================== */

function buildSections(rows) {

    detectedSections = [];
    products = [];

    const groupedRows = [];

    rows.forEach(row => {

        if (!row.text)
            return;

        let existing =
            groupedRows.find(
                r =>
                    r.page === row.page &&
                    Math.abs(
                        r.y - row.y
                    ) < 3
            );

        if (existing) {

            existing.parts.push(
                row
            );

        } else {

            groupedRows.push({

                page:
                    row.page,

                y:
                    row.y,

                parts:
                    [row]

            });
        }

    });

    groupedRows.forEach(r => {

        r.parts.sort(
            (a, b) =>
                a.x - b.x
        );

        r.text =
            r.parts
                .map(
                    p => p.text
                )
                .join(" ")
                .replace(/\s+/g, " ")
                .trim();

    });

    groupedRows.sort((a, b) => {

        if (
            a.page !== b.page
        ) {

            return (
                a.page - b.page
            );

        }

        return b.y - a.y;

    });

    let currentSection =
        null;

    groupedRows.forEach(row => {

        const text =
            row.text;

        if (!text)
            return;

        if (
            isSectionTitle(
                text
            )
        ) {

            currentSection =
                text;

            detectedSections.push({

                title:
                    text

            });

            return;

        }

        if (
            !currentSection
        )
            return;

        const product =
            extractProduct(
                row.parts
            );

        if (
            product
        ) {

            products.push({

                section:
                    currentSection,

                brand:
                    product.brand,

                model:
                    product.model,

                description:
                    product.description

            });

        }

    });

}

/* =====================================================
   SECTION DETECTION
===================================================== */

function isSectionTitle(text) {

    const value =
        text.trim();

    if (
        value.length < 4
    )
        return false;

    const blocked = [

        "MODEL NUMBER",
        "PRODUCT DESCRIPTION",
        "QTY",
        "UNIT PRICE",
        "EXT PRICE",
        "SUBTOTAL",
        "TOTAL",
        "PROJECT",
        "QUOTE",
        "CUSTOMER"

    ];

    const upper =
        value.toUpperCase();

    if (
        blocked.some(
            word =>
                upper.includes(
                    word
                )
        )
    ) {
        return false;
    }

    if (
        /\$/.test(
            value
        )
    ) {
        return false;
    }

    const words =
        value.split(" ");

    const uppercaseWords =
        words.filter(
            word =>
                /^[A-Z0-9&/()-]+$/
                .test(word)
        );

    return (
        words.length >= 1 &&
        uppercaseWords.length ===
        words.length
    );

}

/* =====================================================
   PRODUCT DETECTION
===================================================== */

function extractProduct(parts) {

    if (
        !parts ||
        parts.length < 2
    ) {
        return null;
    }

    parts.sort(
        (a, b) =>
            a.x - b.x
    );

    const model =
        parts[0].text
        .trim();

    const description =
        parts
        .slice(1)
        .map(
            p => p.text
        )
        .join(" ")
        .trim();

    if (
        description.length < 3
    ) {
        return null;
    }

    const firstWord =
        description
        .split(" ")[0] ||
        "";

    return {

        brand:
            firstWord,

        model:
            model,

        description:
            description

    };
}

/* =====================================================
   RENDER SECTIONS
===================================================== */

function renderSections() {

    const container =
        document.getElementById(
            "sectionList"
        );

    if (!container)
        return;

    if (
        !detectedSections.length
    ) {

        container.innerHTML =
            `
            <div class="empty-state">
                No sections detected yet
            </div>
            `;

        return;
    }

    container.innerHTML = "";

    detectedSections.forEach(
        section => {

            const div =
                document.createElement(
                    "div"
                );

            div.className =
                "section-item";

            div.innerHTML =
                `
                ${section.title}
                `;

            container.appendChild(
                div
            );

        }
    );

    updateSectionDropdown();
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
                <br>
                <small>
                    ${product.description}
                </small>
                `;

            container.appendChild(
                card
            );

        }
    );
}

/* =====================================================
   SECTION DROPDOWN
===================================================== */

function updateSectionDropdown() {

    const select =
        document.getElementById(
            "manualSection"
        );

    if (!select)
        return;

    select.innerHTML =
        "";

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
        model,
        description:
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
