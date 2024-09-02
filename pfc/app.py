import asyncio
import json
from pathlib import Path

import nltk
import plotly.graph_objects as go
import plotly.utils
from dotenv import load_dotenv
from fastapi import BackgroundTasks, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from langchain_chroma import Chroma
from langchain_community.document_loaders import TextLoader, UnstructuredMarkdownLoader
from langchain_community.vectorstores.utils import filter_complex_metadata
from langchain_openai import OpenAIEmbeddings
from langchain_unstructured import UnstructuredLoader
from plotly.subplots import make_subplots
from unstructured.cleaners.core import clean_extra_whitespace

from pfc.chain.classifier import Algorithm, Classifier
from pfc.utils.log import create_logger

# Disable uvloop
asyncio.set_event_loop_policy(asyncio.DefaultEventLoopPolicy())

load_dotenv()
app = FastAPI()

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Define paths
BASE_DIR = Path(__file__).resolve().parent
UPLOAD_FOLDER = BASE_DIR / "uploads"
STATIC_FOLDER = BASE_DIR / "static"
RESULTS_FOLDER = BASE_DIR / "results"
DB_LOC = BASE_DIR / "chroma"

# Ensure folders exist
UPLOAD_FOLDER.mkdir(exist_ok=True)
STATIC_FOLDER.mkdir(exist_ok=True)
RESULTS_FOLDER.mkdir(exist_ok=True)
DB_LOC.mkdir(exist_ok=True)

# Mount the static files directory
app.mount("/static", StaticFiles(directory=str(STATIC_FOLDER)), name="static")

ALLOWED_EXTENSIONS = {".txt", ".pdf", ".md", ".html", ".pptx", ".docx"}

log = create_logger(__name__)


def allowed_file(filename: str) -> bool:
    return Path(filename).suffix.lower() in ALLOWED_EXTENSIONS


def create_plotly_figure(
    economic: float, social: float, progressive: float | None, collection_name: str
):
    # Create figure with secondary y-axis
    fig = make_subplots(
        rows=1, cols=2, column_widths=[0.8, 0.2], specs=[[{}, {"type": "color"}]]
    )

    # Add scatter plot for the main point
    fig.add_trace(
        go.Scatter(
            x=[economic],
            y=[social],
            mode="markers+text",
            marker=dict(size=12, color="red"),
            name="Your Position",
            text=[collection_name],
            textposition="top center",
            textfont=dict(size=10),
            hoverinfo="text",
            hovertext=f"{collection_name}<br>Economic: {economic:.2f}<br>Social: {social:.2f}",
        ),
        row=1,
        col=1,
    )

    # Add colored rectangles for quadrants
    fig.add_shape(
        type="rect",
        x0=-10,
        y0=0,
        x1=0,
        y1=10,
        fillcolor="red",
        opacity=0.3,
        layer="below",
        line_width=0,
        row=1,
        col=1,
    )
    fig.add_shape(
        type="rect",
        x0=0,
        y0=0,
        x1=10,
        y1=10,
        fillcolor="blue",
        opacity=0.3,
        layer="below",
        line_width=0,
        row=1,
        col=1,
    )
    fig.add_shape(
        type="rect",
        x0=-10,
        y0=-10,
        x1=0,
        y1=0,
        fillcolor="green",
        opacity=0.3,
        layer="below",
        line_width=0,
        row=1,
        col=1,
    )
    fig.add_shape(
        type="rect",
        x0=0,
        y0=-10,
        x1=10,
        y1=0,
        fillcolor="yellow",
        opacity=0.3,
        layer="below",
        line_width=0,
        row=1,
        col=1,
    )

    # Add quadrant labels
    fig.add_annotation(
        x=0, y=10.5, text="Authority", showarrow=False, font=dict(size=14), row=1, col=1
    )
    fig.add_annotation(
        x=0, y=-10.5, text="Liberty", showarrow=False, font=dict(size=14), row=1, col=1
    )
    fig.add_annotation(
        x=-10.5,
        y=0,
        text="Left",
        showarrow=False,
        textangle=-90,
        font=dict(size=14),
        row=1,
        col=1,
    )
    fig.add_annotation(
        x=10.5,
        y=0,
        text="Right",
        showarrow=False,
        textangle=90,
        font=dict(size=14),
        row=1,
        col=1,
    )

    # Update layout for the main plot
    fig.update_xaxes(
        range=[-10, 10],
        zeroline=True,
        zerolinewidth=2,
        zerolinecolor="black",
        showticklabels=False,
        showgrid=True,
        gridcolor="gray",
        gridwidth=1,
        row=1,
        col=1,
    )
    fig.update_yaxes(
        range=[-10, 10],
        zeroline=True,
        zerolinewidth=2,
        zerolinecolor="black",
        showticklabels=False,
        showgrid=True,
        gridcolor="gray",
        gridwidth=1,
        row=1,
        col=1,
    )

    # Add progressive/conservative bar
    if progressive is not None:
        colorbar = go.Heatmap(
            z=[[progressive]],
            zmin=-10,
            zmax=10,
            colorscale="RdYlGn",
            showscale=False,
        )
        fig.add_trace(colorbar, row=1, col=2)

        # Add Progressive and Conservative labels
        fig.add_annotation(
            x=1.02,
            y=1,
            text="Progressive",
            showarrow=False,
            xref="paper",
            yref="paper",
            font=dict(size=12),
        )
        fig.add_annotation(
            x=1.02,
            y=0,
            text="Conservative",
            showarrow=False,
            xref="paper",
            yref="paper",
            font=dict(size=12),
        )

        # Add line and label for progressive score
        fig.add_shape(
            type="line",
            x0=1.02,
            y0=0.5 + progressive / 20,
            x1=1.05,
            y1=0.5 + progressive / 20,
            xref="paper",
            yref="paper",
            line=dict(color="red", width=2),
        )
        fig.add_annotation(
            x=1.06,
            y=0.5 + progressive / 20,
            text=f"{collection_name} ({progressive:.2f})",
            showarrow=False,
            xref="paper",
            yref="paper",
            font=dict(size=10),
        )

    # Update layout
    fig.update_layout(
        showlegend=False,
        width=1000,
        height=600,
        margin=dict(l=50, r=50, t=50, b=50),
    )

    return fig


@app.get("/")
async def read_index():
    return FileResponse(STATIC_FOLDER / "index.html")


def process_file(file_path: Path, result_file: Path, filename: str):
    try:
        # Create a temporary collection name
        collection_name = f"temp_{filename}"

        # Initialize embedding function and Chroma
        embedding_function = OpenAIEmbeddings(model="text-embedding-3-small")
        chroma = Chroma(
            collection_name=collection_name,
            persist_directory=str(DB_LOC),
            embedding_function=embedding_function,
        )

        # Process the file based on its type
        if file_path.suffix.lower() in [".html", ".pdf", ".pptx", ".docx"]:
            nltk.download("punkt_tab", quiet=True)
            nltk.download("averaged_perceptron_tagger_eng", quiet=True)
            docs = filter_complex_metadata(
                UnstructuredLoader(
                    file_path=str(file_path),
                    post_processors=[clean_extra_whitespace],
                ).load_and_split()
            )
            chroma.add_documents(docs)
        elif file_path.suffix.lower() == ".txt":
            chroma.add_documents(TextLoader(str(file_path)).load_and_split())
        elif file_path.suffix.lower() == ".md":
            chroma.add_documents(
                UnstructuredMarkdownLoader(
                    file_path=str(file_path), post_processors=[clean_extra_whitespace]
                ).load_and_split()
            )
        else:
            raise ValueError(f"Unsupported file type: {file_path.suffix}")

        # Classify the document
        classifier = Classifier(chroma_location=str(DB_LOC), openai_model="gpt-4o-mini")
        results = classifier.classify(collection_name, algorithm=Algorithm.sapply)

        response_data = {"results": results, "filename": filename}

        # Save results to file
        with result_file.open("w") as f:
            json.dump(response_data, f)

        # Clean up: remove the temporary file and collection
        file_path.unlink()
        chroma.delete_collection()

        return response_data

    except Exception as e:
        log.error(f"Error processing file: {str(e)}")
        if file_path.exists():
            file_path.unlink()
        raise


@app.post("/classify")
async def classify_file(background_tasks: BackgroundTasks, file: UploadFile = File(...)):
    if not file or not file.filename:
        raise HTTPException(status_code=400, detail="No file provided")

    if not allowed_file(file.filename):
        raise HTTPException(status_code=400, detail="File type not allowed")

    # Check if results already exist
    result_file = RESULTS_FOLDER / f"{file.filename}.json"
    if result_file.exists():
        with result_file.open() as f:
            return JSONResponse(content=json.load(f))

    # Save the file temporarily
    file_path = UPLOAD_FOLDER / file.filename
    with file_path.open("wb") as buffer:
        content = await file.read()
        buffer.write(content)

    # Add the processing task to background tasks
    background_tasks.add_task(process_file, file_path, result_file, file.filename)

    return JSONResponse(content={"message": "File uploaded and processing started"})


@app.get("/documents")
async def get_documents():
    documents = []
    for result_file in RESULTS_FOLDER.glob("*.json"):
        with result_file.open() as f:
            data = json.load(f)
            documents.append(
                {
                    "filename": data["filename"],
                    "economic": data["results"]["economic"],
                    "social": data["results"]["social"],
                    "progressive": data["results"].get("progressive"),
                }
            )
    return JSONResponse(content=documents)


@app.get("/documents/{filename}")
async def get_document(filename: str):
    result_file = RESULTS_FOLDER / f"{filename}.json"
    if result_file.exists():
        with result_file.open() as f:
            return JSONResponse(content=json.load(f))
    else:
        raise HTTPException(status_code=404, detail="Document not found")


@app.delete("/documents/{filename}")
async def delete_document(filename: str):
    result_file = RESULTS_FOLDER / f"{filename}.json"
    if result_file.exists():
        result_file.unlink()
        return JSONResponse(
            content={"message": f"Document {filename} deleted successfully"}
        )
    else:
        raise HTTPException(status_code=404, detail="Document not found")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
