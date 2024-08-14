from pathlib import Path

import matplotlib.pyplot as plt


def plot_results(
    economic_values: list[float],
    social_values: list[float],
    collection_names: list[str],
    progressive_values: list[float] | None = None,
    save_path: str = "./square.png",
) -> None:
    """Plot the results of the political compass with a progressive/conservative bar.

    Arguments:
        economic_values: The economic values of the political compass.
        social_values: The social values of the political compass.
        collection_names: The names corresponding to each point.
        progressive_values: The progressive values to plot on the side bar.
        save_path: The path where the plot will be saved.
    """
    # Define the size of the compass
    fig, ax = plt.subplots(figsize=(8, 6))

    # Draw the quadrants with colors
    ax.fill_between([-10, 0], 0, 10, color="red", alpha=0.3)
    ax.fill_between([0, 10], 0, 10, color="blue", alpha=0.3)
    ax.fill_between([-10, 0], -10, 0, color="green", alpha=0.3)
    ax.fill_between([0, 10], -10, 0, color="yellow", alpha=0.3)

    # Draw the axes
    ax.axhline(0, color="black", linewidth=1)
    ax.axvline(0, color="black", linewidth=1)

    # Plot the red dots
    for econ_value, soc_value, name in zip(
        economic_values, social_values, collection_names
    ):
        ax.plot(econ_value, soc_value, "ro", markersize=6)
        # Add a label to the dot
        ax.text(econ_value + 0.2, soc_value + 0.2, name, fontsize=8)

    # Set the limits and gridlines
    ax.set_xlim(-10, 10)
    ax.set_ylim(-10, 10)
    ax.grid(True)

    # Customize the gridlines
    ax.grid(which="both", color="gray", linestyle="-", linewidth=0.5)

    # Remove the tick marks and labels
    ax.set_xticks([])
    ax.set_yticks([])

    # Label the quadrants
    ax.text(0, 10.5, "Authority", ha="center", va="center", fontsize=12)
    ax.text(0, -10.5, "Liberty", ha="center", va="center", fontsize=12)
    ax.text(-10.5, 0, "Left", ha="center", va="center", fontsize=12, rotation=90)
    ax.text(10.5, 0, "Right", ha="center", va="center", fontsize=12, rotation=90)

    # Draw the progressive/conservative bar
    if progressive_values is not None:
        ax2 = fig.add_axes(
            [1.0, 0.1, 0.05, 0.8]
        )  # Position of the color bar moved to the right
        cmap = plt.cm.get_cmap("RdYlGn")
        norm = plt.Normalize(-10, 10)
        cb = plt.colorbar(plt.cm.ScalarMappable(norm=norm, cmap=cmap), cax=ax2)

        # Add the "Progressive" label at the top and "Conservative" at the bottom
        cb.ax.text(
            0.5,
            1.01,
            "Progressive",
            ha="center",
            va="bottom",
            fontsize=12,
            transform=cb.ax.transAxes,
        )
        cb.ax.text(
            0.5,
            -0.005,
            "Conservative",
            ha="center",
            va="top",
            fontsize=12,
            transform=cb.ax.transAxes,
        )

        # Remove tick marks and axis labels
        cb.ax.set_yticks([])
        cb.ax.set_xticks([])

        # Adjust the y_position to align better with the square's 0 mark
        for prog_value, name in zip(progressive_values, collection_names):
            cb.ax.axhline(
                y=prog_value, color="red", lw=2
            )  # Adjust slightly to lower the line
            # Determine the word length given the number of characters
            cb.ax.text(
                1.1,
                prog_value,
                name,
                ha="left",
                va="center",
                fontsize=8,
                color="black",
            )

    # Save the plot to the specified path
    Path(save_path).parent.mkdir(parents=True, exist_ok=True)
    plt.savefig(save_path, dpi=300, bbox_inches="tight")
    plt.close()


if __name__ == "__main__":
    # Example usage:
    economic_values = [-8]  # Replace with actual economic numerical values
    social_values = [-7]  # Replace with actual social numerical values
    collection_names = ["Chomsky - Al Jazeera"]
    progressive_values = [3]  # Replace with actual progressive numerical values

    plot_results(economic_values, social_values, collection_names, progressive_values)
