let detectedSections = [];
let products = [];

async function readQuote() {

    alert("Starting PDF Reader");

    const file =
        document.getElementById("pdfFile").files[0];

    if (!file) {
        alert("Select a PDF first");
        return;
    }

    alert("File selected: " + file.name);

    try {

        const pdf =
            await pdfjsLib
                .getDocument({
                    data: await file.arrayBuffer()
                })
                .promise;

        alert(
            "PDF Loaded. Pages: " +
            pdf.numPages
        );

    }
    catch(error){

        console.error(error);

        alert(
            "PDF Error"
        );

    }

}
