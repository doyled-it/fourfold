import matplotlib.pyplot as plt


def plot_results(
    economic_values: list[float],
    social_values: list[float],
    collection_names: list[str],
    save_path: str = "./square.png",
) -> None:
    """Plot the results of the political compass.

    Arguments:
        economic_value: The economic value of the political compass.
        social_value: The social value of the political compass.
        save_path: The path where the plot will be saved.
    """
    # Define the size of the compass
    plt.figure(figsize=(6, 6))

    # Draw the quadrants with colors
    plt.fill_between([-10, 0], 0, 10, color="red", alpha=0.3)
    plt.fill_between([0, 10], 0, 10, color="blue", alpha=0.3)
    plt.fill_between([-10, 0], -10, 0, color="green", alpha=0.3)
    plt.fill_between(
        [0, 10], -10, 0, color="yellow", alpha=0.3
    )  # Changed to light yellow

    # Draw the axes
    plt.axhline(0, color="black", linewidth=1)
    plt.axvline(0, color="black", linewidth=1)

    # Plot the red dot
    for econ_value, soc_value, name in zip(
        economic_values, social_values, collection_names
    ):
        plt.plot(econ_value, soc_value, "ro", markersize=6)
        # Add a label to the dot
        plt.text(econ_value, soc_value, name, fontsize=8)

    # Set the limits and gridlines
    plt.xlim(-10, 10)
    plt.ylim(-10, 10)
    plt.grid(True)

    # Customize the gridlines
    plt.grid(which="both", color="gray", linestyle="-", linewidth=0.5)

    # Remove the tick marks and labels
    plt.xticks([])
    plt.yticks([])

    # Label the quadrants
    plt.text(0, 10.5, "Authoritarian", ha="center", va="center", fontsize=12)
    plt.text(0, -10.5, "Libertarian", ha="center", va="center", fontsize=12)
    plt.text(-10.5, 0, "Left", ha="center", va="center", fontsize=12, rotation=90)
    plt.text(10.5, 0, "Right", ha="center", va="center", fontsize=12, rotation=90)

    # Save the plot to the specified path
    plt.savefig(save_path)
    plt.close()


if __name__ == "__main__":
    # Example usage:
    economic_value = -8  # Replace with the actual economic numerical value
    social_value = -7  # Replace with the actual social numerical value

    plot_results(economic_value, social_value)
